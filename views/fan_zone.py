"""Fan Zone: games built on the same numbers the analysts use. Fan points never affect a player's impact score."""
import html
import json

import streamlit as st

from tacticly import state, ui
from tacticly.data import for_tier
from tacticly.engine import DEFAULT_CFG, METRICS, POS, POS_KEYS
from tacticly.fanzone import GAMES, GP, LEVELS, QUIZ, XI, XIB, FanZone, Store, today
from tacticly.model import fmt, mval, ordn

ui.page_setup()
ds = state.dataset()
full = for_tier(ds, ds["maxTier"])
FZ = FanZone(full, Store(), state._score(st.session_state.version, ds["maxTier"], json.dumps(DEFAULT_CFG, sort_keys=True), full))
F = FZ.F
FZ.settle_forecast()
game = st.query_params.get("game", "")


def go(g=""):
    if g:
        st.query_params["game"] = g
    else:
        st.query_params.pop("game", None)
    st.rerun()


def act(fn, *a):
    """Run a game action, then show any points message once."""
    fn(*a)
    st.session_state.fz_msgs = F.messages[:]
    st.rerun()


for m in st.session_state.pop("fz_msgs", []):
    st.toast(m, icon=":material/stars:")


def header(title, lede, s=None):
    if st.button("← Back to Fan Zone", type="tertiary", help="Your progress is kept"):
        go()
    a, b = st.columns([4, 1])
    a.title(title)
    a.markdown(lede)
    if s:
        b.metric("points this game", s["score"])


def dots(n, at, res):
    out = "".join(f'<span style="display:inline-grid;place-items:center;width:26px;height:26px;border-radius:50%;margin-right:4px;font-size:.8rem;'
                  f'border:{"2px solid " + ui.ACCENT if i == at else "1px solid rgba(128,128,128,.4)"};'
                  f'background:{"rgba(47,163,122,.2)" if res[i] is True else "rgba(217,88,58,.2)" if res[i] is False else "transparent"}">'
                  f'{"✓" if res[i] is True else "✕" if res[i] is False else i + 1}</span>' for i in range(n))
    st.html(f"<div>{out}</div>")


def finished(s, right, of):
    with st.container(border=True):
        st.markdown(f"### Game complete: {right} of {of} right")
        st.caption(f"{s['score']} points were added to your total. The result stays in your history.")
        a, b = st.columns([1, 3])
        if a.button("Play again", type="primary", key="again"):
            FZ.start(s["game"])
            st.rerun()
        if b.button("Choose another game", key="another"):
            go()


def name_of(pid):
    return FZ.G(pid)["p"]["name"]


# ------------------------------------------------------------------ hub
def hub():
    lv, p = F.level(), F.points
    a, b = st.columns([1.6, 1])
    a.title("Fan Zone")
    a.markdown("Play with the same numbers the analysts use. Fan points never affect a player’s impact score.")
    with b, st.container(border=True):
        st.markdown(f"**{lv['name']}** · {p} points")
        st.progress(min(1.0, (p - lv["frm"]) / (lv["to"] - lv["frm"])) if lv["to"] else 1.0)
        st.caption((f"{lv['to'] - p} points to {LEVELS[lv['i'] + 1][1]}" if lv["to"] else "Top level reached")
                   + (f" · {F.streak()}-day streak" if F.streak() else ""))

    dk = F.s["daily"].get(today())
    with st.container(border=True):
        c1, c2 = st.columns([4, 1])
        c1.markdown("##### Today’s challenge: spot the hidden gem")
        c1.caption("Four players. One does far more for their club than the headline numbers admit. 25 points.")
        if c2.button("Played today" if dk and dk.get("pick") else "Play", key="hub_daily", type="primary", width="stretch"):
            go("daily")

    cards = [("higher-lower", "Two players, one number. Three levels of five rounds.", "5 points a round"),
             ("guess", "Five players. Fewer clues, more points.", "Up to 25 points a player"),
             ("quiz", f"{len(QUIZ)} short questions that punish lazy thinking.", "10 points a question"),
             ("predict", "Pick the standout player of a past match, then see how it went.", "50 points a match"),
             ("xi", "Eleven players on a reputation budget. Stars cost more.", "Up to 70 points")]
    cols = st.columns(len(cards))
    for c, (gid, d, pts) in zip(cols, cards):
        s = FZ.peek(gid)
        on = FZ.began(s) and not s["done"]
        with c, st.container(border=True, height=230):
            st.markdown(f"**{GAMES[gid]}**")
            st.caption(d)
            if on:
                q = FZ.progress(s)
                st.progress(q["at"] / q["of"])
                st.caption(f"Level {s['i'] // 5 + 1}, round {s['i'] % 5 + 1}" if gid == "higher-lower" else f"{q['at']} of {q['of']} {q['word']}")
                label = "Resume game →"
            elif s and s["done"]:
                st.caption(f"Completed, {s['score']} points")
                label = "Play again"
            else:
                st.caption(pts)
                label = "Play"
            if st.button(label, key=f"hub_{gid}", width="stretch", type="primary" if on else "secondary"):
                if s and s["done"]:
                    FZ.start(gid)
                go(gid)

    a, b, c = st.columns(3, gap="medium")
    with a, st.container(border=True):
        st.markdown("#### Achievements")
        for x in FZ.achievements():
            st.markdown(f"{'🏅' if x['ok'] else '○'} **{x['n']}**  \n<span class='tc-small'>{x['d']}</span>", unsafe_allow_html=True)
    with b, st.container(border=True):
        st.markdown("#### This device’s table")
        st.caption("Practice bots with fixed scores. There are no other real users in this prototype.")
        board = sorted([("Corner-flag Karim (practice bot)", 420, 0), ("Back-post Nour (practice bot)", 210, 0),
                        ("Halfway Hany (practice bot)", 80, 0), (F.s["name"], p, 1)], key=lambda x: -x[1])
        for i, (n, v, me) in enumerate(board):
            st.markdown(f"{i + 1}. {'**' + html.escape(n) + '**' if me else html.escape(n)} — {v}")
        nm = st.text_input("Your name", F.s["name"], max_chars=20, key="fz_name")
        if nm.strip() and nm != F.s["name"]:
            F.s["name"] = nm.strip()
            F.save()
    with c, st.container(border=True):
        st.markdown("#### Points history")
        st.caption(f"Adds up to {p} points")
        H = F.s["hist"]
        show_all = st.toggle(f"Show all {len(H)} entries", key="fz_hist_all") if len(H) > 8 else False
        if not H:
            st.caption("Nothing yet. Today’s challenge is a good start.")
        for h in H[: len(H) if show_all else 8]:
            st.markdown(f"{html.escape(h['label'])} — **{'+' + str(h['pts']) if h['pts'] else '0'}**")
        if F.s["results"]:
            st.markdown("##### Completed games")
            for r in F.s["results"][: 99 if show_all else 4]:
                score = f" ({r['right']} of {r['of']} right)" if r.get("of") else ""
                st.markdown(f"{GAMES[r['game']]}{score} — {r['score']}")
        st.caption("Saved in outputs/fanzone.json on the machine running the app." if F.saved else "Progress could not be saved to disk.")


# ------------------------------------------------------------------ daily
def daily():
    q = FZ.daily()
    if not q:
        header("Spot the hidden gem", "")
        st.info("This dataset has too few ranked players for a daily challenge.")
        return
    ans, done = FZ.G(q["ans"]), bool(q["pick"])
    header("Spot the hidden gem", f"Four {POS[ans['pos']]['name'].lower()}. Headline numbers are shown. "
                                  "Whose estimated team impact is much better than these suggest?")
    for pid in q["opts"]:
        r = FZ.G(pid)
        a, b, c = st.columns([3, 3, 1.2])
        a.html(ui.who(r, 44))
        if done:
            b.markdown(f"{ordn(r['rankTrad'])} conventional, **{ordn(r['rank'])}** impact" + (" ✓" if pid == q["ans"] else " ✕ your answer" if pid == q["pick"] else ""))
        else:
            b.caption(" · ".join(f"{METRICS[m]['label']} {mval(m, r['metrics'][m]['v']) if METRICS[m]['kind'] == 'rate' else fmt(r['p']['stats'].get(METRICS[m]['f']))}"
                                 for m in POS[r["pos"]]["trad"]))
            if c.button("This one", key=f"d_{pid}"):
                act(FZ.act_daily, pid)
    if done:
        with st.container(border=True):
            st.markdown(f"### {'Right.' if q['pick'] == ans['id'] else 'Not this time.'} It was {ans['p']['name']}.")
            for x in FZ.L.explain(ans)["points"][:3]:
                st.markdown(f"- {x['t']}")
            if st.button("See their profile"):
                ui.open_player(ans["id"])


# ------------------------------------------------------------------ guess
def guess():
    s = FZ.session("guess")
    g = s["rounds"][s["i"]]
    ans = FZ.G(g["ans"])
    right = sum(1 for r in s["rounds"] if r["out"] == r["ans"])
    last = s["i"] == len(s["rounds"]) - 1
    header("Guess the player", f"Player {s['i'] + 1} of {len(s['rounds'])}. Six candidates in the same role, one guess. Each new clue lowers the prize by five points.", s)
    dots(len(s["rounds"]), s["i"], [None if r["out"] is None else r["out"] == r["ans"] for r in s["rounds"]])
    a, b = st.columns(2, gap="large")
    with a, st.container(border=True):
        for i, c in enumerate(g["clues"]):
            if i < g["n"] or g["out"]:
                st.markdown(f"**{i + 1}.** {c}")
        if not g["out"]:
            if g["n"] < 5 and st.button("Show another clue"):
                act(FZ.act_guess_clue)
            st.caption(f"Worth {GP[g['n'] - 1]} points now" + (", already earned for this player" if F.done("guess:" + g["ans"]) else ""))
    with b:
        for pid in g["opts"]:
            r = FZ.G(pid)
            x, y = st.columns([3, 2])
            if g["out"]:
                x.html(ui.who(r, 38))
                y.markdown("✓ answer" if pid == g["ans"] else "✕ your answer" if pid == g["out"] else "")
            else:
                x.html(f'<div class="tc-row">{ui.avatar_html(r["p"], r["t"], 38, badge=False)}<b>{html.escape(r["p"]["name"])}</b></div>')
                if y.button("Guess", key=f"g_{pid}"):
                    act(FZ.act_guess, pid)
        if g["out"]:
            st.markdown(f"**{'Correct with ' + str(g['n']) + ' clue' + ('s' if g['n'] > 1 else '') + ': +' + str(g['paid']) + ' points.' if g['out'] == g['ans'] else 'It was ' + ans['p']['name'] + '.'}**")
            if not last and st.button("Next player", type="primary"):
                act(FZ.act_guess_next)
    if s["done"]:
        finished(s, right, len(s["rounds"]))


# ------------------------------------------------------------------ higher or lower
def higher_lower():
    s = FZ.session("higher-lower")
    if not s:
        header("Higher or lower", "")
        st.info("This dataset has too few ranked players for this game.")
        return
    h = s["rounds"][s["i"]]
    label, _, show = FZ.HLM[h["m"]]
    a, b = FZ.G(h["a"]), FZ.G(h["b"])
    lv, rd = s["i"] // 5, s["i"] % 5
    last = s["i"] == len(s["rounds"]) - 1
    header("Higher or lower", f"**{label}.** Is {b['p']['name']} higher or lower than {a['p']['name']}?", s)
    st.markdown(f"**Level {lv + 1} of 3: {FZ.HL_LEVELS[lv][0]}** · Round {rd + 1} of 5")
    dots(5, rd, [r["out"] for r in s["rounds"][lv * 5: lv * 5 + 5]])
    mx = max(abs(h["va"]), abs(h["vb"])) or 1

    def card(r, v, visible):
        st.html(f'<div style="display:grid;justify-items:center;gap:6px;text-align:center">{ui.avatar_html(r["p"], r["t"], 112)}'
                f'<b style="font-size:1.3rem">{html.escape(r["p"]["name"])}</b><span class="tc-small">{html.escape(r["t"]["name"])}, {POS[r["pos"]]["one"]}</span>'
                f'<span style="font-size:2.4rem;font-weight:700">{show(v) if visible else "?"}</span>'
                + (ui.bar(100 * abs(v) / mx, ui.ACCENT if v == max(h["va"], h["vb"]) else ui.GREY, "80%") if visible else "") + "</div>")
    x, m, y = st.columns([2, 1, 2])
    with x:
        card(a, h["va"], True)
    with m:
        if h["out"] is None:
            if st.button("▲ Higher", type="primary", width="stretch"):
                act(FZ.act_hl, True)
            if st.button("▼ Lower", width="stretch"):
                act(FZ.act_hl, False)
        else:
            st.markdown(f"### {'Correct' if h['out'] else 'Wrong'}")
            st.caption(f"You said {'higher' if h['pick'] == '1' else 'lower'}" + (f", +{h['paid']} points" if h["out"] else ""))
            if not last and st.button(f"Start level {lv + 2}" if rd == 4 else "Next round", type="primary", width="stretch"):
                act(FZ.act_hl_next)
        st.caption(f"Run {F.s.get('run', 0)} · best {F.s.get('best', 0)}")
    with y:
        card(b, h["vb"], h["out"] is not None)
    if h["out"] is not None and rd == 4 and not last:
        st.markdown(f"**Level {lv + 1} complete: {sum(1 for r in s['rounds'][lv * 5: lv * 5 + 5] if r['out'])} of 5 right.** {2 - lv} level{'s' if lv == 0 else ''} left.")
    if s["done"]:
        finished(s, sum(1 for r in s["rounds"] if r["out"]), 15)


# ------------------------------------------------------------------ quiz
def quiz():
    s = FZ.session("quiz")
    i = s["i"]
    q = QUIZ[i]
    pick = s["answers"].get(str(i))
    done = pick is not None
    right = sum(1 for k, v in s["answers"].items() if v == QUIZ[int(k)]["a"])
    header("Football IQ", f"Question {i + 1} of {len(QUIZ)}. {right} right so far. The first answer counts.", s)
    dots(len(QUIZ), i, [None if str(k) not in s["answers"] else s["answers"][str(k)] == x["a"] for k, x in enumerate(QUIZ)])
    st.markdown(f"### {q['q']}")
    for j, o in enumerate(q["o"]):
        if done:
            mark = ("✓ " + ("Your answer, correct" if j == pick else "Correct answer")) if j == q["a"] else "✕ Your answer" if j == pick else ""
            st.markdown(f"{'**' + o + '**' if j == q['a'] else o}  {'— ' + mark if mark else ''}")
        elif st.button(o, key=f"q_{i}_{j}", width="stretch"):
            act(FZ.act_quiz, j)
    if done:
        with st.container(border=True):
            st.markdown(q["e"])
            paid = s["paid"].get(str(i))
            st.caption(q["s"] + (f". {'+' + str(paid) + ' points' if paid else 'Points for this question were earned earlier'}" if pick == q["a"] else ""))
    a, b = st.columns(2)
    if a.button("Previous"):
        act(FZ.act_quiz_go, i - 1)
    if b.button("Next question" if done else "Skip", type="primary" if done and not s["done"] else "secondary"):
        act(FZ.act_quiz_go, i + 1)
    if s["done"]:
        finished(s, right, len(QUIZ))


# ------------------------------------------------------------------ match replay
def predict():
    s0 = FZ.peek("predict")
    header("Match replay", f"These {'simulated ' if FZ.L.demo else ''}matches are over. The result stays hidden until you lock a pick, "
                           "and points are settled from the recorded match index.", s0)
    s = FZ.session("predict")
    if not s:
        st.info("Match replays need player-match records, which this dataset does not include.")
    else:
        g = s["rounds"][s["i"]]
        m = FZ.ds["matches"][g["mi"]]
        T = {t["id"]: t for t in FZ.ds["teams"]}
        h, a = T[m["home"]], T[m["away"]]
        done = g["out"] is not None
        cols = st.columns(len(s["rounds"]))
        for n, (c, r) in enumerate(zip(cols, s["rounds"])):
            if c.button(f"Match {n + 1}{'' if r['out'] is None else ' ✓' if r['out'] else ' ✕'}", key=f"rep_{n}", type="primary" if n == s["i"] else "secondary"):
                act(FZ.act_rep_go, n)
        with st.container(border=True):
            st.html(f'<div class="tc-row" style="justify-content:center;gap:24px"><span class="tc-row">{ui.crest(h, 38)}<b>{html.escape(h["name"])}</b></span>'
                    f'<b style="font-size:1.6rem">{str(m["hg"]) + "–" + str(m["ag"]) if done else "v"}</b>'
                    f'<span class="tc-row"><b>{html.escape(a["name"])}</b>{ui.crest(a, 38)}</span></div>'
                    f'<p class="tc-small" style="text-align:center">{"Simulated match, not a real result" if FZ.L.demo else "Historical replay"}, round {m["md"]}'
                    f'{". xG " + fmt(m["hxg"], 1) + "–" + fmt(m["axg"], 1) if done else ""}</p>')
        st.markdown("**Who had the highest match index for their role?**")
        cols = st.columns(3)
        for k, o in enumerate(g["opts"]):
            r = FZ.G(o["id"])
            with cols[k % 3], st.container(border=True):
                st.html(ui.who(r, 46, f"{r['t']['name']}, {POS[r['pos']]['one']}"))
                if done:
                    st.markdown(f"Index **{o['ix']}**" + (" ✓ standout" if o["id"] == g["win"] else "") + (" · your pick" if o["id"] == g["pick"] else ""))
                elif st.button("Selected" if g["tent"] == o["id"] else "Pick", key=f"rp_{o['id']}", type="primary" if g["tent"] == o["id"] else "secondary"):
                    act(FZ.act_rep_pick, o["id"])
        if done:
            win = next(o for o in g["opts"] if o["id"] == g["win"])
            st.markdown(f"**{'You called it: +' + str(g['paid']) + ' points.' if g['out'] else 'It was ' + name_of(g['win']) + ', index ' + str(win['ix']) + '.'}**")
            left = next((i for i, r in enumerate(s["rounds"]) if r["out"] is None and i != s["i"]), None)
            if left is not None and st.button("Next match", type="primary"):
                act(FZ.act_rep_go, left)
        else:
            if st.button("Lock my pick", type="primary", disabled=not g["tent"]):
                act(FZ.act_rep_lock)
            st.caption("One pick per match. 50 points if right.")
        if s["done"]:
            finished(s, sum(1 for r in s["rounds"] if r["out"]), len(s["rounds"]))

    fc = F.s["preds"].get("forecast")
    with st.container(border=True):
        st.markdown("#### Open forecast: the official data")
        st.markdown("Which role will have the least certain leader once the official dataset is loaded? (Lowest share of weight mixes won by its top player.)")
        cols = st.columns(6)
        for c, k in zip(cols, POS_KEYS):
            if c.button(POS[k]["name"], key=f"fc_{k}", disabled=bool(fc), type="primary" if fc and fc["pick"] == k else "secondary"):
                act(FZ.act_forecast, k)
        st.caption((f"Settled: it was {POS[fc['ans']]['name'].lower()}. {'You called it.' if fc['ans'] == fc['pick'] else 'Not this time.'}" if fc["settled"]
                    else f"Locked in: {POS[fc['pick']]['name']}. Waiting for official data. It cannot be settled on demo data.") if fc
                   else "One pick, 50 points. It stays open until there is a real result to settle it.")


# ------------------------------------------------------------------ impact XI
def impact_xi():
    s = FZ.session("xi")
    L = FZ.xi_pick(s)
    sel = s["slot"]
    f = [r for r in L if r]
    cost = sum(FZ.xi_cost(r) for r in f)
    av = sum(r["cpis"] for r in f) / len(f) if f else 0
    clubs = {}
    for r in f:
        clubs[r["p"]["teamId"]] = clubs.get(r["p"]["teamId"], 0) + 1
    header("Build your Impact XI", f"Cost is reputation: the player’s conventional ranking score. Spend at most {XIB} points, two players per club, "
                                   "and find impact others miss.", s)
    a, b = st.columns(2, gap="large")
    with a:
        st.caption("Choose a slot")
        for row in ([8, 9, 10], [7], [5, 6], [1, 2, 3, 4], [0]):
            cols = st.columns(len(row))
            for c, i in zip(cols, row):
                r = L[i]
                txt = f"{XI[i][0]}: {FZ.L.sur(r['p'])} ({fmt(r['cpis'])} for {FZ.xi_cost(r)})" if r else XI[i][0]
                if c.button(txt, key=f"slot_{i}", type="primary" if i == sel else "secondary", width="stretch"):
                    act(FZ.act_xi_slot, i)
        m1, m2 = st.columns(2)
        m1.metric(f"of {XIB} reputation points", cost, delta="over budget" if cost > XIB else None, delta_color="inverse")
        m2.metric(f"average impact, {len(f)} of 11 picked", fmt(av, 1) if f else "–")
        if s["done"]:
            X = s["result"]
            with st.container(border=True):
                st.markdown(f"### You {fmt(X['av'], 1)}, model {fmt(X['v'], 1)}")
                st.caption(f"You reached {fmt(X['pct'])}% of the model’s budget XI (cost {X['c']}): {', '.join(X['names'])}. {s['score']} points were added to your total.")
                if st.button("Play again", type="primary"):
                    FZ.start("xi")
                    st.rerun()
        else:
            if st.button("Submit and compare with the model’s XI", type="primary", disabled=not (len(f) == 11 and cost <= XIB)):
                act(FZ.act_xi_submit)
            st.caption("Select a chosen player again in the list to remove them.")
        st.caption("This averages individual scores. Partnerships and tactical fit are not modelled, so it does not predict how this team would perform.")
    with b, st.container(border=True, height=640):
        pos = XI[sel][0]
        st.markdown(f"#### {'Options at' if s['done'] else 'Choose a'} {POS[pos]['one']}")
        st.caption("Sorted by impact" + (". This XI is submitted and locked." if s["done"] else ""))
        cur = L[sel]
        for r in FZ.R["ranks"][pos]:
            if r in f and r is not cur:
                continue
            here = r is cur
            cl = clubs.get(r["p"]["teamId"], 0) - (1 if cur and cur["p"]["teamId"] == r["p"]["teamId"] else 0) >= 2
            over = cost - (FZ.xi_cost(cur) if cur else 0) + FZ.xi_cost(r) > XIB
            bad = not here and (cl or over)
            x, y = st.columns([3, 1.3])
            x.html(ui.who(r, 36, r["t"]["name"] + (": two already picked" if bad and cl else ": over budget" if bad else "")))
            if y.button(("✓ " if here else "") + f"{fmt(r['cpis'])} for {FZ.xi_cost(r)}", key=f"xp_{r['id']}", disabled=bad or s["done"], width="stretch",
                        type="primary" if here else "secondary"):
                act(FZ.act_xi_pick, r["id"])


{"": hub, "daily": daily, "guess": guess, "higher-lower": higher_lower, "quiz": quiz, "predict": predict, "xi": impact_xi}.get(game, hub)()
