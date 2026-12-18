"""Fan Zone logic: sessions, points and saved progress. Reads the model, never writes to it.

HOW PROGRESS IS KEPT
  One JSON file, outputs/fanzone.json (git-ignored), saved after every action. Streamlit has no browser
  storage, so progress belongs to whoever runs this copy of the app: fine for a local demo, but on a shared
  deployment every visitor would share it (swap Store for a per-user store there).
  games[dataset][game] is the current session of a game. Its questions, options, player pairs and numbers are
  drawn ONCE when the session starts and stored, so leaving the page, refreshing or changing the model cannot
  alter a question, an answer or a result.
  Points: every paid round has a round id (session + round) and a content key (the same question or pair).
  Each is paid once. The total is always the sum of the ledger; the history records every entry.
  There is deliberately no "clear progress" control.
"""
from __future__ import annotations

import datetime as dt
import json
import random
import time

from .data import ROOT, is_demo
from .engine import DEFAULT_CFG, METRICS, POS, POS_KEYS, PROCESSES, num, score_league, stability
from .model import DEFAULT_CLS, League, fmt, lc, mval, ordn, pc, sgn

STORE = ROOT / "outputs" / "fanzone.json"
LEVELS = [(0, "Football Fan"), (100, "Football Expert"), (250, "Tactical Analyst"), (500, "Elite Scout"), (900, "Football Intelligence Master")]
GAMES = {"higher-lower": "Higher or lower", "guess": "Guess the player", "quiz": "Football IQ", "predict": "Match replay", "xi": "Build your Impact XI"}
GP = [25, 20, 15, 10, 5]
XI = [("GK", 50, 90), ("FB", 13, 70), ("CB", 37, 74), ("CB", 63, 74), ("FB", 87, 70), ("DM", 35, 52), ("DM", 65, 52), ("AM", 50, 36),
      ("FW", 17, 20), ("FW", 50, 13), ("FW", 83, 20)]
XIB = 650

QUIZ = [
    dict(q="Player A scored 20 of their team’s 80 goals. Player B scored 12 of 25. Whose team relied more on one scorer?", o=["Player A’s, because 20 is more than 12", "Player B’s, at 48% of the goals", "They relied equally"], a=1, e="A’s share is 25%, B’s is 48%. B’s club leaned harder on one player, although that does not prove B is the better striker.", s="Invented scenario"),
    dict(q="A centre-back makes 9 clearances a match, the most in the league. What does that tell you first?", o=["They are the best defender in the league", "Their team probably spends a lot of time under pressure", "They cannot pass"], a=1, e="Clearance volume follows workload. Duel success and possession-adjusted numbers say more about quality.", s="Concept"),
    dict(q="Two players each win 3 tackles per 90. One team has 65% possession, the other 35%. Who is more active relative to their chances to tackle?", o=["The player in the 65% team", "The player in the 35% team", "No difference"], a=0, e="With 65% of the ball there are fewer moments to defend. Adjusted, 3 tackles become 4.3 there and 2.3 in the 35% team.", s="Invented scenario"),
    dict(q="A forward has 4 goals from 9.0 xG. What is the most reasonable reading?", o=["They get into good positions and finishing may recover", "They are a poor player", "xG must be wrong"], a=0, e="Getting chances tends to repeat from season to season better than finishing runs do. Nine xG of chances has value.", s="Concept"),
    dict(q="A team wins 2.0 points per match with a midfielder and 1.0 without. What can you conclude?", o=["The midfielder is worth one point per match", "There is an association worth investigating", "The midfielder is the best in the league"], a=1, e="The matches missed may have been against stronger opponents, or with others injured too. That is why the model adjusts and still avoids causal claims.", s="Invented scenario"),
    dict(q="Which number best isolates a goalkeeper’s own work?", o=["Clean sheets", "Goals prevented against post-shot xG", "Goals conceded"], a=1, e="Post-shot xG accounts for how hard the shots were. Clean sheets and goals conceded also measure the defence.", s="Concept"),
    dict(q="A shot has an xG of 0.10. What does that mean?", o=["It was struck at 10% power", "Similar shots are scored about 1 time in 10", "The keeper saves it 10% of the time"], a=1, e="xG is the historical scoring rate of comparable chances.", s="Concept"),
    dict(q="How many clubs played in the 2025–26 Egyptian Premier League?", o=["18", "20", "21"], a=2, e="The league grew from 18 to 21 after relegation was cancelled the season before and three clubs came up.", s="Verified: Wikipedia, 2025–26 Egyptian Premier League"),
    dict(q="After the first phase in 2025–26, how did the Egyptian Premier League split?", o=["Top 7 and bottom 14", "Top 6 and bottom 15", "Top 10 and bottom 11"], a=0, e="Seven clubs went to the championship group, fourteen to the relegation group. Clubs therefore played different numbers of matches, which is why Tacticly measures playing time as a share.", s="Verified: Wikipedia, 2025–26 Egyptian Premier League"),
    dict(q="A ranking keeps the same leader in 95% of tested weight mixes. What does that mean?", o=["95% chance they are truly the best", "The result does not depend much on the weights", "95% of fans agree"], a=1, e="It measures robustness to our assumptions. If all versions share the same blind spot, they can all be wrong together.", s="Concept"),
    dict(q="Which attacking midfielder deserves more credit for creation?", o=["10 assists from 5.0 xA", "5 assists from 9.0 xA", "Impossible to compare at all"], a=1, e="The second one created far better chances; team-mates missed them. Assists depend on someone else’s finish.", s="Invented scenario"),
    dict(q="A defensive midfielder has no goals and no assists all season. Their impact score…", o=["Must be low", "Can be among the highest in the league", "Cannot be calculated"], a=1, e="The role is judged on recoveries, interceptions, tackles, progression and security on the ball. Goals are not in the formula for this role.", s="Concept"),
]


def today():
    return dt.date.today().isoformat()


# ---------------------------------------------------------------- store
class Store:
    def __init__(self, path=None):
        self.path = path or STORE   # looked up at call time, so tests can redirect it
        try:
            s = json.loads(self.path.read_text(encoding="utf-8")) if self.path.exists() else {}
        except (OSError, ValueError):
            s = {}
        base = dict(name="You", ledger={}, rounds={}, hist=[], preds={}, days=[], games={}, daily={}, results=[], best=0, run=0, n=0)
        self.s = {**base, **s}
        self.saved = True
        self.messages = []

    def save(self):
        try:
            self.path.parent.mkdir(parents=True, exist_ok=True)
            tmp = self.path.with_suffix(".tmp")
            tmp.write_text(json.dumps(self.s, ensure_ascii=False), encoding="utf-8")
            tmp.replace(self.path)
            self.saved = True
        except OSError:
            self.saved = False

    @property
    def points(self):
        return sum(self.s["ledger"].values())

    def award(self, key, pts, label, rid=None):
        """Returns the points actually added. key = the content (paid once ever); rid = session + round (settled once)."""
        rid = rid or key
        if rid in self.s["rounds"]:
            return self.s["rounds"][rid]
        paid = 0 if key in self.s["ledger"] else pts
        if key not in self.s["ledger"]:
            self.s["ledger"][key] = pts
        self.s["rounds"][rid] = paid
        self.s["hist"].insert(0, dict(t=time.time(), label=label, pts=paid, rid=rid))
        self.touch()
        self.save()
        if paid:
            self.messages.append(f"+{paid} points: {label}")
        elif pts:
            self.messages.append("Right. You already earned the points for this one")
        return paid

    def done(self, key):
        return key in self.s["ledger"]

    def touch(self):
        if today() not in self.s["days"]:
            self.s["days"].append(today())

    def streak(self):
        d, n, days = dt.date.today(), 0, set(self.s["days"])
        if d.isoformat() not in days:
            d -= dt.timedelta(days=1)
        while d.isoformat() in days:
            n += 1
            d -= dt.timedelta(days=1)
        return n

    def level(self):
        p = self.points
        i = sum(1 for lv in LEVELS if p >= lv[0]) - 1
        return dict(i=i, name=LEVELS[i][1], frm=LEVELS[i][0], to=LEVELS[i + 1][0] if i + 1 < len(LEVELS) else None)

    def count(self, pre, won=False):
        return sum(1 for k, v in self.s["ledger"].items() if k.startswith(pre) and (not won or v > 0))


# ---------------------------------------------------------------- the games
class FanZone:
    """Games always use the full dataset and the default model, so sliders and the data tier cannot change an answer."""

    def __init__(self, ds_full, store: Store, R=None):
        self.ds = ds_full
        self.F = store
        self.R = R or score_league(ds_full, DEFAULT_CFG)
        self.L = League(ds_full, self.R, ds_full["maxTier"], is_demo(ds_full), dict(DEFAULT_CLS))
        m = ds_full["meta"]
        self.key = ":".join(str(x) for x in (m.get("source", ""), m.get("seed", m.get("season", "")), len(ds_full["teams"]), len(ds_full["players"])))

    def G(self, pid):
        return self.R["byId"].get(pid)

    def eligible_all(self):
        return [r for k in POS_KEYS for r in self.R["ranks"][k]]

    # ---- sessions ----
    def _ids(self, s):
        ids = []
        for r in s.get("rounds", []):
            ids += [r.get("a"), r.get("b"), r.get("ans"), r.get("win")] + [o["id"] if isinstance(o, dict) else o for o in r.get("opts", [])]
        ids += list(s.get("slots", {}).values())
        return [x for x in ids if isinstance(x, str)]

    def peek(self, g):
        s = self.F.s["games"].get(self.key, {}).get(g)
        return s if s and all(self.G(x) for x in self._ids(s)) else None

    def session(self, g):
        return self.peek(g) or self.start(g)

    def start(self, g):
        self.F.s["n"] = self.F.s.get("n", 0) + 1
        s = getattr(self, "new_" + g.replace("-", "_"))()
        if not s:
            return None
        s.update(id=f"{g}-{self.F.s['n']}-{int(time.time() * 1000):x}", game=g, score=0, done=False, started=time.time())
        self.F.s["games"].setdefault(self.key, {})[g] = s
        self.F.save()
        return s

    def finish(self, s, right=None, of=None):
        if s["done"]:
            return
        s["done"] = True
        self.F.s["results"].insert(0, dict(t=time.time(), game=s["game"], id=s["id"], score=s["score"], right=right, of=of))
        self.F.save()

    def progress(self, s):
        if not s:
            return None
        if s["game"] == "xi":
            return dict(at=len(s["slots"]), of=11, word="picked")
        if s["game"] == "quiz":
            return dict(at=len(s["answers"]), of=len(QUIZ), word="answered")
        return dict(at=sum(1 for r in s["rounds"] if r.get("out") is not None), of=len(s["rounds"]), word="played")

    def began(self, s):
        return bool(s) and (self.progress(s)["at"] > 0 or any(r.get("n", 1) > 1 or r.get("tent") for r in s.get("rounds", [])))

    def _settle(self, s, r, key, pts, label, ok, k):
        r["paid"] = self.F.award(key, pts if ok else 0, label, f"{s['id']}:{k}")
        s["score"] += r["paid"]

    # ---- daily: one answer, seeded by date, stored on first view ----
    def daily(self):
        d = self.F.s["daily"].get(today())
        if d and all(self.G(x) for x in [d["ans"], *d["opts"]]):
            return d
        rnd = random.Random("daily" + today() + self.key)
        alls = [x for x in self.eligible_all() if x.get("rankTrad") and x.get("rank")]

        def is_gem(x):
            return self.L.classify(x)["id"] == "gem"

        def rest(a):
            return [x for x in alls if x is not a and x["pos"] == a["pos"] and not is_gem(x) and (x.get("gain") or 0) <= 0]
        gems = [x for x in alls if is_gem(x) and len(rest(x)) >= 3]
        a = gems or sorted([x for x in alls if len(rest(x)) >= 3], key=lambda x: -(x.get("gain") or 0))[:5]
        if not a:
            return None
        ans = a[rnd.randrange(len(a))]
        opts = [ans] + rnd.sample(rest(ans), 3)
        rnd.shuffle(opts)
        q = dict(ans=ans["id"], opts=[x["id"] for x in opts], pick=d["pick"] if d and d.get("pick") and self.G(d["pick"]) else None)
        self.F.s["daily"][today()] = q
        self.F.save()
        return q

    def act_daily(self, a):
        q = self.daily()
        if q["pick"]:
            return
        q["pick"] = a
        self.F.award("daily:" + today(), 25 if a == q["ans"] else 0, "Daily hidden gem")
        self.F.save()

    # ---- guess the player ----
    def _guess_round(self, ans):
        t, s = self.L.top_metrics(ans, 2), self.L.top_share(ans)
        others = [r for r in self.R["ranks"][ans["pos"]] if r is not ans]
        opts = [ans] + random.sample(others, min(5, len(others)))
        random.shuffle(opts)
        m0 = METRICS[t[0]["k"]]
        clues = [f"A {POS[ans['pos']]['one']} with {fmt(ans['p']['minutes'])} minutes. {POS[ans['pos']]['why']}",
                 f"Standout number: {lc(m0['label'])} of {mval(t[0]['k'], t[0]['v'])}{'' if m0['kind'] == 'rate' else ' per 90'}, better than {round(t[0]['pct'])}% of the role.",
                 f"Delivers {pc(s['v'])} of their club’s {PROCESSES[s['k']]['d']}." if s else f"Second-best metric: {METRICS[t[1]['k']]['label']}.",
                 f"Impact score {fmt(ans['cpis'])}, {ordn(ans['rank'])} in the role." + (f" Replacement gap {sgn(ans['gap'])}." if ans["gap"] is not None else ""),
                 f"Plays for {ans['t']['name']}."]
        return dict(ans=ans["id"], n=1, out=None, opts=[r["id"] for r in opts], clues=clues)

    def new_guess(self):
        top = [r for r in self.eligible_all() if r["rank"] <= 6]
        fresh = [r for r in top if not self.F.done("guess:" + r["id"])]
        random.shuffle(fresh)
        rest = [r for r in top if r not in fresh]
        random.shuffle(rest)
        return dict(i=0, rounds=[self._guess_round(a) for a in (fresh + rest)[:5]])

    def act_guess(self, a):
        s = self.session("guess")
        g = s["rounds"][s["i"]]
        if g["out"] or a not in g["opts"]:
            return
        g["out"] = a
        ok = a == g["ans"]
        self._settle(s, g, "guess:" + g["ans"] + ("" if ok else ":miss:" + s["id"]), GP[g["n"] - 1], "Guess the player", ok, s["i"])
        if all(r["out"] for r in s["rounds"]):
            self.finish(s, sum(1 for r in s["rounds"] if r["out"] == r["ans"]), len(s["rounds"]))
        self.F.save()

    def act_guess_clue(self):
        s = self.session("guess")
        g = s["rounds"][s["i"]]
        if not g["out"]:
            g["n"] = min(5, g["n"] + 1)
            self.F.save()

    def act_guess_next(self):
        s = self.session("guess")
        if s["rounds"][s["i"]]["out"] and s["i"] < len(s["rounds"]) - 1:
            s["i"] += 1
            self.F.save()

    # ---- higher or lower: three levels of five rounds ----
    HLM = {
        "xg": ("Expected goals (xG) this season", lambda r: r["p"]["stats"].get("xg"), lambda v: fmt(v, 1)),
        "assists": ("Assists this season", lambda r: r["p"]["stats"].get("assists"), lambda v: fmt(v)),
        "shots": ("Shots this season", lambda r: r["p"]["stats"].get("shots"), lambda v: fmt(v)),
        "def": ("Tackles, interceptions and recoveries per 90", lambda r: (r["p"]["stats"]["tackles"] + r["p"]["stats"]["interceptions"] + r["p"]["stats"]["recoveries"]) * 90 / r["p"]["minutes"]
                if all(num(r["p"]["stats"].get(k)) for k in ("tackles", "interceptions", "recoveries")) else None, lambda v: fmt(v, 1)),
        "share": ("Share of the club’s ball progression", lambda r: r["shares"]["progression"]["v"], pc),
        "cpis": ("Impact score", lambda r: r["cpis"], lambda v: fmt(v, 1)),
        "gap": ("Replacement gap (points above the club’s cover)", lambda r: r["gap"], sgn),
        "pct": ("Positional percentile for impact", lambda r: r["percentile"], ordn),
    }
    HL_LEVELS = [("Season totals", ["xg", "assists", "shots"]), ("Rates and shares", ["def", "share"]), ("Inside the model", ["cpis", "gap", "pct"])]

    def _pair(self, ms, used):
        for i in range(400):
            M = "cpis" if i > 300 else random.choice(ms)
            _, f, show = self.HLM[M]
            pool = [r for r in self.eligible_all() if (M in ("cpis", "gap", "pct") or r["pos"] != "GK") and num(f(r))]
            if not pool:
                continue
            a = random.choice(pool)
            if M == "xg" and f(a) < 1:
                continue
            c = [r for r in pool if r["pos"] == a["pos"] and r is not a and show(f(r)) != show(f(a))]
            if not c:
                continue
            b = random.choice(c)
            key = f"hl:{M}:{'-'.join(sorted([a['id'], b['id']]))}"
            if key in used or (i < 200 and self.F.done(key)):
                continue
            used.add(key)
            return dict(m=M, a=a["id"], b=b["id"], va=f(a), vb=f(b), key=key, out=None)
        return None

    def new_higher_lower(self):
        rounds, used = [], set()
        for _, ms in self.HL_LEVELS:
            for _ in range(5):
                r = self._pair(ms, used)
                if not r:
                    return None
                rounds.append(r)
        return dict(i=0, rounds=rounds)

    def act_hl(self, higher):
        s = self.session("higher-lower")
        h = s["rounds"][s["i"]]
        if h["out"] is not None:
            return
        h["pick"] = "1" if higher else "0"
        h["out"] = (h["vb"] > h["va"]) == higher
        self.F.s["run"] = self.F.s.get("run", 0) + 1 if h["out"] else 0
        self.F.s["best"] = max(self.F.s.get("best", 0), self.F.s["run"])
        self._settle(s, h, h["key"] + ("" if h["out"] else ":miss:" + s["id"]), 5, "Higher or lower", h["out"], s["i"])
        if s["i"] == len(s["rounds"]) - 1:
            self.finish(s, sum(1 for r in s["rounds"] if r["out"]), 15)
        self.F.save()

    def act_hl_next(self):
        s = self.session("higher-lower")
        if s["rounds"][s["i"]]["out"] is not None and s["i"] < len(s["rounds"]) - 1:
            s["i"] += 1
            self.F.save()

    # ---- quiz ----
    def new_quiz(self):
        return dict(i=0, answers={}, paid={})

    def act_quiz(self, j):
        s = self.session("quiz")
        i = str(s["i"])
        if i in s["answers"]:
            return
        s["answers"][i] = j
        ok = j == QUIZ[s["i"]]["a"]
        r = {}
        self._settle(s, r, f"quiz:{i}" + ("" if ok else ":miss:" + s["id"]), 10, f"Football IQ question {s['i'] + 1}", ok, i)
        s["paid"][i] = r["paid"]
        if len(s["answers"]) == len(QUIZ):
            self.finish(s, sum(1 for k, v in s["answers"].items() if v == QUIZ[int(k)]["a"]), len(QUIZ))
        self.F.save()

    def act_quiz_go(self, i):
        self.session("quiz")["i"] = i % len(QUIZ)
        self.F.save()

    # ---- match replay: settled only from records in the dataset ----
    def new_predict(self):
        ms = self.ds.get("matches") or []
        if not ms:
            return None
        ok = [i for i in range(len(ms)) if not self.F.done(f"pred:{self.key}#{i}")]
        pool = ok if len(ok) >= 8 else list(range(len(ms)))
        rounds = [r for r in (self._replay_round(mi) for mi in random.sample(pool, min(8, len(pool)))) if r]
        return dict(i=0, rounds=rounds) if rounds else None

    def _replay_round(self, mi):
        rows = []
        for pid, a in (self.ds.get("playerMatches") or {}).items():
            x = next((q for q in a if q[0] == mi), None)
            if x and x[1] >= 60 and self.G(pid):
                rows.append(dict(id=pid, ix=x[2]))
        if len(rows) < 2:
            return None
        rows.sort(key=lambda r: (-r["ix"], r["id"]))
        win = rows[0]
        lower = [x for x in rows if x["ix"] < win["ix"]]
        opts = [win] + random.sample(lower, min(5, len(lower)))
        random.shuffle(opts)
        return dict(mi=mi, win=win["id"], opts=opts, tent=None, out=None)

    def act_rep_go(self, i):
        self.session("predict")["i"] = i
        self.F.save()

    def act_rep_pick(self, a):
        s = self.session("predict")
        g = s["rounds"][s["i"]]
        if g["out"] is None:
            g["tent"] = a
            self.F.save()

    def act_rep_lock(self):
        s = self.session("predict")
        g = s["rounds"][s["i"]]
        if g["out"] is not None or not g["tent"]:
            return
        g["pick"] = g["tent"]
        g["out"] = g["pick"] == g["win"]
        self._settle(s, g, f"pred:{self.key}#{g['mi']}", 50, "Match replay", g["out"], s["i"])
        if all(r["out"] is not None for r in s["rounds"]):
            self.finish(s, sum(1 for r in s["rounds"] if r["out"]), len(s["rounds"]))
        self.F.save()

    def act_forecast(self, k):
        if self.F.s["preds"].get("forecast"):
            return
        self.F.s["preds"]["forecast"] = dict(pick=k, settled=False)
        self.F.touch()
        self.F.save()
        self.F.messages.append("Forecast locked. No points until official data settles it")

    def settle_forecast(self):
        f = self.F.s["preds"].get("forecast")
        if not f or f["settled"] or self.L.demo:
            return
        s = sorted(((k, stability(self.R["ranks"][k])[self.R["leaders"][k]["id"]]["top1"]) for k in POS_KEYS if self.R["leaders"][k]), key=lambda x: x[1])
        if not s:
            return
        f.update(settled=True, ans=s[0][0])
        self.F.save()
        self.F.award("pred:forecast", 50 if f["ans"] == f["pick"] else 0, "Official data forecast")

    # ---- impact XI ----
    @staticmethod
    def xi_cost(r):
        return max(5, round(r["trad"]))

    def new_xi(self):
        return dict(slot=0, slots={})

    def xi_pick(self, s):
        out = []
        for i in range(11):
            r = self.G(s["slots"].get(str(i)))
            out.append(r if r and r["eligible"] else None)
        return out

    def xi_bench(self):
        best = None
        order = sorted(XI, key=lambda x: len(self.R["ranks"][x[0]]))
        for step in range(61):
            lam = step * .05
            used, club, team = set(), {}, []
            for p, _, _ in order:
                c = [r for r in self.R["ranks"][p] if r["id"] not in used and club.get(r["p"]["teamId"], 0) < 2]
                if not c:
                    return None
                r = max(c, key=lambda r: r["cpis"] - lam * self.xi_cost(r))
                used.add(r["id"])
                club[r["p"]["teamId"]] = club.get(r["p"]["teamId"], 0) + 1
                team.append(r)
            cost = sum(self.xi_cost(r) for r in team)
            v = sum(r["cpis"] for r in team) / len(team)
            if cost <= XIB and (not best or v > best["v"]):
                best = dict(t=team, c=cost, v=v)
        return best

    def act_xi_slot(self, i):
        self.session("xi")["slot"] = i
        self.F.save()

    def act_xi_pick(self, pid):
        s = self.session("xi")
        if s["done"]:
            return
        k = str(s["slot"])
        if s["slots"].get(k) == pid:
            del s["slots"][k]
        else:
            s["slots"][k] = pid
            L = self.xi_pick(s)
            nxt = next((i for i, x in enumerate(L) if not x), None)
            if nxt is not None:
                s["slot"] = nxt
        self.F.save()

    def act_xi_submit(self):
        s = self.session("xi")
        L = self.xi_pick(s)
        if s["done"] or any(x is None for x in L) or sum(self.xi_cost(r) for r in L) > XIB:
            return
        B = self.xi_bench()
        av = sum(r["cpis"] for r in L) / 11
        s["score"] += self.F.award("xi:done", 30, "Completed an Impact XI", s["id"] + ":done")
        if B and av >= .9 * B["v"]:
            s["score"] += self.F.award("xi:90", 40, "Impact XI within 90% of the model", s["id"] + ":90")
        s["result"] = dict(av=av, v=B["v"] if B else av, pct=100 * av / B["v"] if B else 100, c=B["c"] if B else 0,
                           names=[self.L.sur(r["p"]) for r in B["t"]] if B else [])
        self.finish(s)

    # ---- achievements ----
    def achievements(self):
        led, w = self.F.s["ledger"], (lambda p: self.F.count(p, True))
        return [dict(n="First touch", d="Earn your first points", ok=self.F.points > 0),
                dict(n="One-clue wonder", d="Guess a player from a single clue", ok=any(k.startswith("guess:") and v == 25 for k, v in led.items())),
                dict(n="Sharp mind", d="Get 10 quiz questions right", ok=w("quiz:") >= 10),
                dict(n="On a run", d="Reach 5 in a row in Higher or Lower", ok=self.F.s.get("best", 0) >= 5),
                dict(n="Called it", d="Pick the standout in a match replay", ok=w("pred:") >= 1),
                dict(n="Gem hunter", d="Solve 3 daily challenges", ok=w("daily:") >= 3),
                dict(n="Bargain builder", d="Reach 90% of the model’s XI", ok=bool(led.get("xi:90")))]
