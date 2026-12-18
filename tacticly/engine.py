"""Scoring engine: pure functions, no Streamlit.

A line-by-line port of the engine in the original web prototype (prototype/index.html), so both give the same
numbers. tests/test_engine.py checks every score against a fixture produced by the JavaScript version.

Everything on every page comes from score_league(dataset, config).
"""
from __future__ import annotations

import math
from functools import cmp_to_key

# Metric dictionary. kind: per90 (count -> per 90), rate (num/den %), diff90 ((a - b) per 90)
METRICS = {
    "goals": dict(label="Goals", kind="per90", f="goals", d="Goals scored, penalties included"),
    "xg": dict(label="Expected goals (xG)", kind="per90", f="xg", d="Sum of the scoring probability of every shot taken"),
    "sot": dict(label="Shots on target", kind="per90", f="sot", d="Shots that would go in without a save, plus goals"),
    "assists": dict(label="Assists", kind="per90", f="assists", d="Final pass before a goal"),
    "xa": dict(label="Expected assists (xA)", kind="per90", f="xa", d="xG of the shots a player's passes created"),
    "keyPasses": dict(label="Key passes", kind="per90", f="keyPasses", d="Passes that led directly to a shot"),
    "crossPct": dict(label="Cross completion", kind="rate", num="crossesCompleted", den="crosses", d="Share of crosses that reached a team-mate"),
    "dribbles": dict(label="Successful dribbles", kind="per90", f="dribbles", d="Opponents beaten with the ball"),
    "boxTouches": dict(label="Touches in the box", kind="per90", f="boxTouches", d="Touches inside the opposition penalty area"),
    "f3Passes": dict(label="Final-third passes", kind="per90", f="f3Passes", d="Completed passes into the final third"),
    "progPasses": dict(label="Progressive passes", kind="per90", f="progPasses", d="Passes that move the ball clearly closer to goal"),
    "progCarries": dict(label="Progressive carries", kind="per90", f="progCarries", d="Carries that move the ball clearly closer to goal"),
    "passPct": dict(label="Pass completion", kind="rate", num="passesCompleted", den="passes", d="Share of passes completed"),
    "turnovers": dict(label="Possession lost", kind="per90", f="turnovers", neg=True, d="Dispossessions and miscontrols. Lower is better"),
    "tackles": dict(label="Tackles won", kind="per90", f="tackles", d="Tackles that won the ball"),
    "interceptions": dict(label="Interceptions", kind="per90", f="interceptions", d="Opposition passes cut out"),
    "recoveries": dict(label="Ball recoveries", kind="per90", f="recoveries", d="Loose balls won back"),
    "blocks": dict(label="Blocks", kind="per90", f="blocks", d="Shots and crosses blocked"),
    "clearances": dict(label="Clearances", kind="per90", f="clearances", d="Balls cleared from danger"),
    "aerialPct": dict(label="Aerial duels won", kind="rate", num="aerialsWon", den="aerials", d="Share of aerial duels won"),
    "duelPct": dict(label="Ground duels won", kind="rate", num="duelsWon", den="duels", d="Share of ground duels won"),
    "errors": dict(label="Errors leading to shots", kind="per90", f="errors", neg=True, d="Mistakes that led to an opposition shot. Lower is better"),
    "savePct": dict(label="Save percentage", kind="rate", num="saves", den="sotFaced", d="Share of on-target shots saved"),
    "goalsPrevented": dict(label="Goals prevented (PSxG − GA)", kind="diff90", a="psxg", b="goalsConceded",
                           d="Derived: post-shot xG faced minus goals conceded. Negative means more conceded than the shots were worth"),
    "crossesClaimed": dict(label="Crosses claimed", kind="per90", f="crossesClaimed", d="High balls caught or punched clear"),
    "sweeper": dict(label="Sweeper actions", kind="per90", f="sweeper", d="Defensive actions outside the penalty area"),
    "cleanSheets": dict(label="Clean sheets", kind="per90", f="cleanSheets", d="Matches finished without conceding while playing 60+ minutes"),
}

# Team processes: a player's share of these is the raw material of the Team Contribution Score.
# ctx tells the opportunity adjustment which side of possession creates the chance to act.
PROCESSES = {
    "finishing": dict(label="Finishing", f=["xg"], ctx="on", d="xG"),
    "creation": dict(label="Chance creation", f=["xa"], ctx="on", d="xA"),
    "progression": dict(label="Ball progression", f=["progPasses", "progCarries"], ctx="on", d="progressive passes and carries"),
    "winning": dict(label="Ball winning", f=["tackles", "interceptions", "recoveries"], ctx="off", d="tackles, interceptions and recoveries"),
    "protection": dict(label="Box protection", f=["blocks", "clearances", "aerialsWon"], ctx="off", d="blocks, clearances and aerials won"),
    "shotstopping": dict(label="Shot stopping", f=["saves"], ctx="none", d="saves"),
    "command": dict(label="Area command", f=["crossesClaimed", "sweeper"], ctx="off", d="crosses claimed and sweeper actions"),
}
MAP_PROCESSES = ["finishing", "creation", "progression", "winning", "protection", "shotstopping"]

# Position configuration: the only place positional football judgement is encoded.
# slots = how many of this role a side normally starts, used to separate starters from cover.
POS = {
    "GK": dict(name="Goalkeepers", one="goalkeeper", slots=1, xy=(8, 50),
               why="Judged on goals prevented against shot difficulty, not clean sheets, which belong to the whole defence.",
               ips={"goalsPrevented": .30, "savePct": .22, "crossesClaimed": .16, "sweeper": .12, "passPct": .10, "errors": .10},
               tcs={"shotstopping": .65, "command": .35}, trad=["cleanSheets", "savePct"]),
    "FB": dict(name="Fullbacks / wingbacks", one="fullback", slots=2, xy=(36, 80),
               why="A two-way job: carry the ball up the flank, supply the box, and still win the duel at the other end.",
               ips={"progCarries": .16, "progPasses": .14, "keyPasses": .14, "xa": .14, "crossPct": .08, "tackles": .12, "interceptions": .12, "duelPct": .10},
               tcs={"progression": .35, "creation": .30, "winning": .35}, trad=["assists", "tackles"]),
    "CB": dict(name="Central defenders", one="central defender", slots=2, xy=(26, 28),
               why="Duel success and reading of play come first, then clean build-up. Clearance volume alone mostly reflects pressure.",
               ips={"duelPct": .18, "aerialPct": .18, "interceptions": .16, "progPasses": .16, "blocks": .12, "clearances": .08, "passPct": .06, "errors": .06},
               tcs={"protection": .40, "winning": .30, "progression": .30}, trad=["clearances", "cleanSheets"]),
    "DM": dict(name="Defensive midfielders", one="defensive midfielder", slots=2, xy=(50, 46),
               why="Wins the ball back and starts the next attack. Almost none of it shows up in goals or assists.",
               ips={"recoveries": .20, "interceptions": .20, "progPasses": .20, "tackles": .15, "passPct": .15, "turnovers": .10},
               tcs={"winning": .45, "progression": .40, "creation": .15}, trad=["tackles", "passPct"]),
    "AM": dict(name="Attacking midfielders", one="attacking midfielder", slots=1, xy=(70, 74),
               why="Measured by the quality of chances made, not by whether a team-mate finished them.",
               ips={"xa": .22, "keyPasses": .16, "progCarries": .14, "f3Passes": .14, "xg": .12, "dribbles": .10, "recoveries": .06, "turnovers": .06},
               tcs={"creation": .50, "progression": .30, "finishing": .20}, trad=["goals", "assists"]),
    "FW": dict(name="Strikers / wingers", one="forward", slots=3, xy=(86, 34),
               why="Chance quality outweighs goals, which swing with finishing luck over one season.",
               ips={"xg": .24, "xa": .16, "goals": .12, "sot": .12, "dribbles": .12, "keyPasses": .10, "boxTouches": .08, "recoveries": .06},
               tcs={"finishing": .50, "creation": .30, "progression": .20}, trad=["goals", "assists"]),
}
POS_KEYS = list(POS)

DEFAULT_CFG = {
    "w": {"ips": 30, "tcs": 30, "ris": 40},
    "ris": {"participation": 55, "gap": 30, "standout": 15},
    "shareWeight": 60,                         # share vs opportunity-adjusted rate inside TCS
    "k": 300,                                  # reliability shrinkage, in minutes
    "elig": {"mode": "share", "value": 40},    # % of own club's available minutes, or absolute minutes
    "drop": None,                              # metric key left out (ablation test)
}

# Raw season counts can never be negative; a part can never exceed its whole. The adapter enforces both.
RAW_PAIRS = [("goals", "shots"), ("sot", "shots"), ("passesCompleted", "passes"), ("crossesCompleted", "crosses"),
             ("aerialsWon", "aerials"), ("duelsWon", "duels"), ("saves", "sotFaced")]


def num(v) -> bool:
    return isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v)


def mean(a):
    s = 0
    for x in a:
        s += x
    return s / (len(a) or 1)


def sdev(a):
    m = mean(a)
    return math.sqrt(mean([(x - m) ** 2 for x in a]))


def clamp(x, a, b):
    return max(a, min(b, x))


def metric_value(p, key):
    m, s = METRICS[key], p.get("stats") or {}
    if not p.get("minutes"):
        return None
    if m["kind"] == "per90":
        v = s.get(m["f"])
        return v * 90 / p["minutes"] if num(v) else None
    if m["kind"] == "rate":
        a, b = s.get(m["num"]), s.get(m["den"])
        return 100 * a / b if num(a) and num(b) and b >= 5 else None
    if m["kind"] == "diff90":
        a, b = s.get(m["a"]), s.get(m["b"])
        return (a - b) * 90 / p["minutes"] if num(a) and num(b) else None
    return None


def process_share(p, t, key):
    """Player's share of a team process. Only fields present for BOTH player and team are summed."""
    a = b = 0
    ok = False
    for f in PROCESSES[key]["f"]:
        pv, tv = (p.get("stats") or {}).get(f), (t.get("totals") or {}).get(f)
        if num(pv) and num(tv):
            a += pv
            b += tv
            ok = True
    return a / b if ok and b > 0 else None


def process_rate(p, t, key):
    P = PROCESSES[key]
    a, ok = 0, False
    for f in P["f"]:
        v = (p.get("stats") or {}).get(f)
        if num(v):
            a += v
            ok = True
    if not ok or not p.get("minutes"):
        return None
    poss = clamp(t["possession"] / 100, .25, .75) if num(t.get("possession")) else .5
    adj = .5 / (1 - poss) if P["ctx"] == "off" else .5 / poss if P["ctx"] == "on" else 1
    return a * 90 / p["minutes"] * adj


def pct_rank(v, ref, neg=False):
    """Mid-rank percentile of v within the reference values."""
    if not num(v) or len(ref) < 3:
        return None
    lo = eq = 0
    for r in ref:
        if r < v:
            lo += 1
        elif r == v:
            eq += 1
    p = 100 * (lo + eq / 2) / len(ref)
    return 100 - p if neg else p


def weighted(parts):
    """Weighted mean that re-weights over whatever is available and reports coverage. Missing is never zero."""
    s = w = tot = 0
    for wt, v in parts:
        tot += wt
        if num(v):
            s += wt * v
            w += wt
    return (s / w if w > 0 else None), (w / tot if tot else 0)


def combine(c, w):
    return weighted([(w["ips"], c.get("ips")), (w["tcs"], c.get("tcs")), (w["ris"], c.get("ris"))])[0]


def _by_minutes(a, b):
    d = b["p"]["minutes"] - a["p"]["minutes"]
    if d:
        return 1 if d > 0 else -1
    return -1 if a["id"] < b["id"] else 1


def _tie_break(a, b):
    d = (b.get("ris") or 0) - (a.get("ris") or 0)
    if d:
        return 1 if d > 0 else -1
    return _by_minutes(a, b)


def score_league(ds, cfg, eligible_ids=None):
    """Score every player. Returns {'byId', 'ranks', 'leaders', 'cfg'}; each row is a plain dict."""
    T = {t["id"]: t for t in ds["teams"]}
    R = {"byId": {}, "ranks": {}, "leaders": {}, "cfg": cfg}
    rows = []
    for p in ds["players"]:
        if p.get("position") not in POS or p.get("teamId") not in T:
            continue
        t = T[p["teamId"]]
        share = 100 * p["minutes"] / t["minutesAvailable"] if t.get("minutesAvailable") else None
        if eligible_ids is not None:
            el = p["id"] in eligible_ids
        elif cfg["elig"]["mode"] == "minutes" or share is None:
            el = p["minutes"] >= (cfg["elig"]["value"] if cfg["elig"]["mode"] == "minutes" else 900)
        else:
            el = share >= cfg["elig"]["value"]
        r = dict(p=p, t=t, id=p["id"], pos=p["position"], eligible=el, availableShare=share,
                 metrics={}, shares={}, rates={}, parts={})
        R["byId"][p["id"]] = r
        rows.append(r)

    def ruler(lst, cohort, raw, out, shrink):
        """Put a raw composite on the common ruler: shrink by minutes, then mean 50 / SD 18 within position."""
        ref = [r[raw] for r in cohort if num(r[raw])]
        if len(ref) < 3:
            for r in lst:
                r[out] = None
            return
        m = mean(ref)

        def sh(r):
            if shrink and num(r[raw]):
                return m + (r[raw] - m) * r["p"]["minutes"] / ((r["p"]["minutes"] + cfg["k"]) or 1)
            return r[raw]
        vals = [v for v in (sh(r) for r in cohort) if num(v)]
        m2, s = mean(vals), (sdev(vals) or 1)
        R.setdefault("rulers", {})[cohort[0]["pos"] + out] = {"m": m, "m2": m2, "s": s}
        for r in lst:
            r[out] = clamp(50 + 18 * (sh(r) - m2) / s, 1, 99) if num(r[raw]) else None

    for pos in POS_KEYS:
        C = POS[pos]
        lst = [r for r in rows if r["pos"] == pos]
        cohort = [r for r in lst if r["eligible"]]
        keys = list(C["ips"])
        for k in dict.fromkeys(keys + C["trad"]):
            for r in lst:
                r["metrics"][k] = {"v": metric_value(r["p"], k)}
            ref = [r["metrics"][k]["v"] for r in cohort if num(r["metrics"][k]["v"])]
            for r in lst:
                r["metrics"][k]["pct"] = pct_rank(r["metrics"][k]["v"], ref, METRICS[k].get("neg", False))
        for r in lst:
            r["ipsRaw"], r["coverage"] = weighted([(C["ips"][k], r["metrics"][k]["pct"]) for k in keys if k != cfg.get("drop")])
        ruler(lst, cohort, "ipsRaw", "ips", True)
        tk = list(C["tcs"])
        for k in PROCESSES:
            for r in lst:
                r["shares"][k] = {"v": process_share(r["p"], r["t"], k)}
                r["rates"][k] = {"v": process_rate(r["p"], r["t"], k)}
        for k in tk:
            for g in ("shares", "rates"):
                ref = [r[g][k]["v"] for r in cohort if num(r[g][k]["v"])]
                for r in lst:
                    r[g][k]["pct"] = pct_rank(r[g][k]["v"], ref)
        for r in lst:
            r["shareScore"] = weighted([(C["tcs"][k], r["shares"][k]["pct"]) for k in tk])[0]
            r["rateScore"] = weighted([(C["tcs"][k], r["rates"][k]["pct"]) for k in tk])[0]
            r["tcsRaw"] = weighted([(cfg["shareWeight"], r["shareScore"]), (100 - cfg["shareWeight"], r["rateScore"])])[0]
            r["trad"] = 0
        ruler(lst, cohort, "tcsRaw", "tcs", True)
        # conventional view: season totals of the headline stats people usually quote
        for k in C["trad"]:
            def tot(r, k=k):
                return (r["p"].get("stats") or {}).get(METRICS[k]["f"]) if METRICS[k]["kind"] == "per90" else r["metrics"][k]["v"]
            ref = [v for v in (tot(r) for r in cohort) if num(v)]
            for r in lst:
                pr = pct_rank(tot(r), ref)
                r["trad"] += (50 if pr is None else pr) / len(C["trad"])

    # team-relative pieces need every role's IPS first
    by_team = {}
    for r in rows:
        by_team.setdefault(r["p"]["teamId"], []).append(r)

    def wmean(a):
        w = sum(r["p"]["minutes"] for r in a)
        return sum(r["p"]["minutes"] * r["ips"] for r in a) / w if w else None

    for r in rows:
        mates = [x for x in by_team[r["p"]["teamId"]] if x is not r and num(x["ips"]) and x["p"]["minutes"] >= 90]
        role = sorted([x for x in by_team[r["p"]["teamId"]] if x["pos"] == r["pos"]], key=lambda x: -x["p"]["minutes"])
        starters = {id(x) for x in role[:POS[r["pos"]]["slots"]]}
        r["cover"] = [x for x in mates if x["pos"] == r["pos"] and (id(r) not in starters or id(x) not in starters)]
        r["coverIps"] = wmean(r["cover"]) if r["cover"] else None
        r["gap"] = r["ips"] - r["coverIps"] if num(r["ips"]) and num(r["coverIps"]) else None
        tm = wmean(mates) if mates else None
        r["standout"] = r["ips"] - tm if num(r["ips"]) and num(tm) else None
        pt = r["p"].get("participation")
        r["participation"] = pt["adj"] if pt and num(pt.get("adj")) else None

    for pos in POS_KEYS:
        lst = [r for r in rows if r["pos"] == pos]
        cohort = [r for r in lst if r["eligible"]]
        for k in ("participation", "gap", "standout"):
            ref = [r[k] for r in cohort if num(r[k])]
            for r in lst:
                r["parts"][k] = {"v": r[k], "pct": pct_rank(r[k], ref)}
        for r in lst:
            r["risRaw"], r["risCoverage"] = weighted([(cfg["ris"][k], r["parts"][k]["pct"]) for k in ("participation", "gap", "standout")])
        ruler(lst, cohort, "risRaw", "ris", False)
        for r in lst:
            r["cpis"] = combine(r, cfg["w"])

        # only the impact ranking may use RIS to split ties; the other lists must stay independent of it
        def order(k):
            def cmp(a, b):
                d = b[k] - a[k]
                if d:
                    return 1 if d > 0 else -1
                return _tie_break(a, b) if k == "cpis" else _by_minutes(a, b)
            return sorted([r for r in cohort if num(r[k])], key=cmp_to_key(cmp))
        for k, name in (("cpis", "rank"), ("ips", "rankIps"), ("tcs", "rankTcs"), ("ris", "rankRis"), ("trad", "rankTrad")):
            for i, r in enumerate(order(k)):
                r[name] = i + 1
        R["ranks"][pos] = order("cpis")
        R["leaders"][pos] = R["ranks"][pos][0] if R["ranks"][pos] else None
        n = len(R["ranks"][pos])
        for r in R["ranks"][pos]:
            r["n"] = n

            def q(k, r=r):
                return 100 * (n - r[k] + .5) / n
            r["percentile"] = round(q("rank"))
            r["ipsPct"] = q("rankIps") if r.get("rankIps") else None
            r["tcsPct"] = q("rankTcs") if r.get("rankTcs") else None
            r["risPct"] = q("rankRis") if r.get("rankRis") else None
            r["gain"] = r["rankTrad"] - r["rank"] if r.get("rankTrad") and r.get("rank") else None
    return R


def spearman(a, b):
    """Spearman rank correlation, ties get their average rank."""
    def rk(v):
        s = sorted(((x, i) for i, x in enumerate(v)), key=lambda p: p[0])
        o = [0.0] * len(v)
        i = 0
        while i < len(s):
            j = i
            while j < len(s) and s[j][0] == s[i][0]:
                j += 1
            for k in range(i, j):
                o[s[k][1]] = (i + j - 1) / 2
            i = j
        return o
    if len(a) < 3:
        return None
    x, y = rk(a), rk(b)
    mx, my = mean(x), mean(y)
    n = dx = dy = 0
    for xi, yi in zip(x, y):
        n += (xi - mx) * (yi - my)
        dx += (xi - mx) ** 2
        dy += (yi - my) ** 2
    return n / math.sqrt(dx * dy) if dx and dy else None


# The 36 weight scenarios: every mix in steps of 10 points where each dimension has at least 10% and the three total 100%
WEIGHT_GRID = [{"ips": a, "tcs": b, "ris": 100 - a - b} for a in range(10, 81, 10) for b in range(10, 91 - a, 10)]


def stability(cohort):
    out = {r["id"]: {"top1": 0, "top3": 0, "best": 999, "worst": 0} for r in cohort}
    for w in WEIGHT_GRID:
        def cmp(x, y):
            d = y[1] - x[1]
            if d:
                return 1 if d > 0 else -1
            return _tie_break(x[2], y[2])
        for i, (rid, _, _) in enumerate(sorted(((r["id"], combine(r, w), r) for r in cohort), key=cmp_to_key(cmp))):
            o = out[rid]
            if i == 0:
                o["top1"] += 1
            if i < 3:
                o["top3"] += 1
            o["best"] = min(o["best"], i + 1)
            o["worst"] = max(o["worst"], i + 1)
    for o in out.values():
        o["top1"] = 100 * o["top1"] / len(WEIGHT_GRID)
        o["top3"] = 100 * o["top3"] / len(WEIGHT_GRID)
    return out


def weight_map(cohort, n=26):
    """Leader at the centre of each of the n*n equal cells of the weight triangle (676 for n=26).
    Returns a list of cells {ris, ips, tcs, id}. Areas include the edges where a dimension is near 0%,
    so these shares differ from the 36-mix frequencies by design."""
    cells = []
    for a in range(n):
        for b in range(n - a):
            for up in (1, 0):
                if not up and a + b >= n - 1:
                    continue
                v = [(a, b), (a + 1, b), (a, b + 1)] if up else [(a + 1, b), (a, b + 1), (a + 1, b + 1)]
                m0 = (v[0][0] + v[1][0] + v[2][0]) / 3 / n
                m1 = (v[0][1] + v[1][1] + v[2][1]) / 3 / n
                w = {"ris": m0, "ips": m1, "tcs": 1 - m0 - m1}
                best, bv = None, -1
                for r in cohort:
                    x = combine(r, w)
                    if x > bv:
                        bv, best = x, r
                cells.append({**w, "id": best["id"] if best else None})
    return cells
