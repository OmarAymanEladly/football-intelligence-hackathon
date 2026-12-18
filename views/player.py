"""Player profile: score, evidence, classification, role metrics, team share, with/without, replacement gap."""
import html

import streamlit as st

from tacticly import state, ui
from tacticly.charts import form, shot_map
from tacticly.engine import METRICS, POS, PROCESSES, WEIGHT_GRID, num
from tacticly.model import DIM, FEATURES, fmt, mval, ordn, pc, sgn

ui.page_setup()
L = state.league()
pid = st.query_params.get("id")
r = L.P(pid) if pid else None
if not r:
    st.info("Choose a player from Rankings, Discovery or the Final Six.")
    st.page_link("views/rankings.py", label="Go to Rankings", icon=":material/leaderboard:")
    st.stop()

p, t, pos = r["p"], r["t"], r["pos"]
ex = L.explain(r) if r["eligible"] else None

# ---- header ----
with st.container(border=True):
    a, b, c = st.columns([1.35, 2.2, 1.1])
    a.html(f'<div class="tc-row" style="flex-wrap:wrap;gap:8px">{ui.avatar_html(p, t, 110)}{ui.rosette(r, 120) if r["eligible"] else ""}</div>')
    with b:
        st.markdown(f"## {p['name']}")
        k = L.classify(r)
        tags = [f"{ui.crest(t, 18)} {html.escape(t['name'])}", POS[pos]["one"]]
        if r["eligible"]:
            tags.append(f'<span style="color:{k["c"]}">●</span> {k["n"]}')
        if L.demo:
            tags.append('<span style="border:1px solid #E9A52B;border-radius:6px;padding:0 6px">Synthetic statistics</span>')
        st.html(" &nbsp;·&nbsp; ".join(tags))
        facts = [p.get("roleBasis") == "assumed" and "Detailed role assumed for this demo",
                 num(p.get("apps")) and f"{p['apps']} appearances", num(p.get("starts")) and f"{p['starts']} starts",
                 f"{fmt(p['minutes'])} minutes" + (f" ({fmt(r['availableShare'])}% of the club's)" if num(r["availableShare"]) else "")]
        st.caption(" · ".join(x for x in facts if x))
        if ex:
            st.markdown(f"#### {ex['head']}")
        b1, b2 = st.columns(2)
        if r["eligible"] and b1.button("Add to comparison", disabled=r["id"] in st.session_state.cmp):
            st.session_state.cmp = [x for x in st.session_state.cmp if L.P(x) and L.P(x)["pos"] == pos][:2] + [r["id"]]
            st.toast("Added to the comparison")
        if r["eligible"] and b2.button("Compare the top three"):
            st.session_state.cmp = [x["id"] for x in L.cohort(pos)[:3]]
            st.switch_page("views/compare.py")
    with c:
        if r["eligible"]:
            st.html(f'<div style="text-align:right"><div style="font-size:3.4rem;font-weight:700;line-height:1">{fmt(r["cpis"], 1)}</div>'
                    f'<div class="tc-small">Impact score<br><b>{ordn(r["rank"])}</b> of {r["n"]} {POS[pos]["name"].lower()}</div></div>')
            iv = L.interval(r)
            if iv:
                st.caption(f"80% resampling range {fmt(iv['lo'])}–{fmt(iv['hi'])}" + (" (synthetic matches)" if L.demo else ""))
        else:
            st.warning("Not ranked: played too little under the current eligibility rule.")

if not r["eligible"]:
    st.stop()

left, right = st.columns(2, gap="large")
with left:
    with st.container(border=True):
        st.markdown(f"#### What the evidence says about {L.sur(p)}")
        dot = {"ips": ui.IPS, "tcs": ui.TCS, "ris": ui.RIS}
        st.html("<ul class='tc-pts' style='padding-left:0;list-style:none'>" + "".join(
            f"<li><span style='color:{dot[x['k']]}'>◆</span> {html.escape(x['t'])}</li>" for x in ex["points"]) + "</ul>")

    with st.container(border=True):
        st.markdown("#### Role metrics")
        st.caption(f"Percentile among {r['n']} eligible {POS[pos]['name'].lower()}. Per 90 minutes unless shown as a percentage.")
        st.html("".join(ui.metric_bar(METRICS[k]["label"], mval(k, r["metrics"][k]["v"]), r["metrics"][k].get("pct"), ui.IPS,
                                      f"{ordn(int(r['metrics'][k]['pct']))} percentile" if num(r["metrics"][k].get("pct")) else "not available")
                        for k in POS[pos]["ips"]))
        top, low = L.top_metrics(r), L.low_metric(r)
        if top and low:
            st.caption(f"Strengths: {', '.join(METRICS[x['k']]['label'].lower() for x in top)}. Weakest relative area: "
                       f"{METRICS[low['k']]['label'].lower()}, {ordn(int(low['pct']))} percentile.")

    # Output against expectation: needs season totals only, so it works where a shot map cannot
    with st.container(border=True):
        s, gk = p["stats"], pos == "GK"
        pairs = ([("Shots on target faced", "sotFaced", "Saves", "saves", 0), ("Post-shot xG faced", "psxg", "Goals conceded", "goalsConceded", 1)] if gk else
                 [("Expected goals (xG)", "xg", "Goals", "goals", 1), ("Shots", "shots", "Shots on target", "sot", 0), ("Expected assists (xA)", "xa", "Assists", "assists", 1)])
        ok = [x for x in pairs if num(s.get(x[1])) and num(s.get(x[3]))]
        st.markdown(f"#### {'Shot stopping' if gk else 'Attacking output'} against expectation")
        if not ok:
            st.caption("Goals, xG and shot counts are not in this dataset.")
        else:
            st.caption("Season totals. Each pair shares one scale, starting at zero.")
            out = ""
            for a_, ka, b_, kb, d in ok:
                mx = max(s[ka], s[kb], .01)
                out += ui.metric_bar(a_, fmt(s[ka], d), 100 * s[ka] / mx, ui.GREY) + ui.metric_bar(b_, fmt(s[kb]), 100 * s[kb] / mx, ui.IPS) + "<div style='height:8px'></div>"
            st.html(out)
            m1, m2, m3 = st.columns(3)
            if gk:
                if num(s.get("psxg")) and num(s.get("goalsConceded")):
                    m1.metric("Goals prevented", sgn(s["psxg"] - s["goalsConceded"], 1), help="PSxG faced minus goals conceded. A derived difference that can be below zero")
                if num(r["metrics"].get("savePct", {}).get("v")):
                    m2.metric("Saves", f"{fmt(r['metrics']['savePct']['v'])}%", help="Share of on-target shots saved")
            else:
                if num(s.get("goals")) and num(s.get("xg")):
                    m1.metric("Goals − xG", sgn(s["goals"] - s["xg"], 1), help="A derived difference that can be below zero. Raw xG never is")
                if num(s.get("shots")) and s["shots"] >= 5:
                    m2.metric("On target", f"{fmt(100 * s['sot'] / s['shots'])}%")
                    m3.metric("xG per shot", fmt(s["xg"] / s["shots"], 2), help="The average chance quality")

    with st.container(border=True):
        st.markdown(f"#### Evidence quality: {L.evidence(r)['level'].lower()}")
        st.html(ui.checks_html(L.evidence(r)["checks"]))

with right:
    with st.container(border=True):
        st.markdown("#### How the score is built")
        st.caption("Each dimension runs from 0 to 100 with the positional average at 50.")
        w = st.session_state.cfg["w"]
        tw = sum(w.values())
        st.html("".join(ui.metric_bar(DIM[k]["n"], fmt(r[k], 1), r[k], DIM[k]["c"], f"weight {fmt(100 * w[k] / tw)}%") for k in ("ips", "tcs", "ris")))

    with st.container(border=True):
        k = L.classify(r)
        st.markdown(f"#### Why “{k['n'].lower()}”?")
        st.html(f'<p class="tc-small">Rule: {html.escape(L.cls_def(k["id"]))}.</p>' + ui.checks_html(k["checks"]))
        st.caption("Thresholds are set on the Discovery page.")

    with st.container(border=True):
        st.markdown(f"#### Share of {t['name']}'s work")
        st.caption(f"Season share of each team process, against a typical {POS[pos]['one']} at their own club.")
        st.html("".join(ui.metric_bar(PROCESSES[kk]["label"], pc(r["shares"][kk]["v"]), r["shares"][kk].get("pct"), ui.TCS,
                                      f"typical {pc(L.typical_share(pos, kk))}") for kk in POS[pos]["tcs"]))
        if num(t.get("possession")):
            st.caption(f"{t['name']} average {fmt(t['possession'])}% possession, so defensive counts are scaled "
                       f"{'up' if t['possession'] > 50 else 'down'} and on-ball counts {'down' if t['possession'] > 50 else 'up'}.")

    pt = p.get("participation")
    with st.container(border=True):
        st.markdown(f"#### The team with and without {L.sur(p)}")
        if pt and L.tier == "A" and num(pt.get("onXgd90")):
            st.caption("Team xG Difference (xG − xGA) per 90 minutes. Below zero means the team conceded the better chances.")
            m1, m2, m3 = st.columns(3)
            m1.metric("With", sgn(pt["onXgd90"], 2), help=f"{fmt(pt.get('onMin'))} minutes")
            m2.metric("Without", sgn(pt["offXgd90"], 2), help=f"{fmt(pt.get('offMin'))} minutes")
            m3.metric("Regression coefficient", sgn(pt["adj"], 2), help="Adjusted for team-mates, opponents and home advantage")
            st.caption(f"{ordn(int(r['parts']['participation']['pct']))} percentile in the role. The raw gap mixes in who else played and against whom; "
                       "the adjusted figure is the one used in the score.")
        elif pt and L.tier == "B" and num(pt.get("withPpg")):
            m1, m2, m3 = st.columns(3)
            m1.metric("Points per match with", fmt(pt["withPpg"], 2), help=f"{pt['nWith']} matches")
            m2.metric("Without", fmt(pt["withoutPpg"], 2), help=f"{pt['nWithout']} matches")
            m3.metric("Regression coefficient", sgn(pt["adj"], 2))
        else:
            st.caption("Needs match-level records. In this data tier the team-relative score uses the replacement gap and squad margin only.")

    with st.container(border=True):
        st.markdown(f"#### Replacement gap: {sgn(r['gap']) if r['gap'] is not None else 'n/a'}")
        st.caption(f"Individual performance of everyone at {t['name']} in the same role")
        mates = sorted([x for x in L.R["byId"].values() if x["p"]["teamId"] == t["id"] and x["pos"] == pos and num(x.get("ips")) and x["p"]["minutes"] >= 90],
                       key=lambda x: -x["ips"])
        cover = {id(x) for x in r["cover"]}
        st.html("".join(ui.metric_bar(L.sur(x["p"]), fmt(x["ips"]), x["ips"], ui.ACCENT if x is r else ui.GREY,
                                      f"{fmt(x['p']['minutes'])} min{'' if x is r else ', cover' if id(x) in cover else ', co-starter'}") for x in mates))
        st.caption("The gap compares against cover only, not co-starters. It ignores youth players, role changes and signings.")

    with st.container(border=True):
        st.markdown("#### How firm is this ranking?")
        stb = state.stab(pos)[r["id"]]
        fq = L.resample_freq(pos)
        m1, m2, m3 = st.columns(3)
        m1.metric(f"of {len(WEIGHT_GRID)} weight mixes put them first", f"{fmt(stb['top1'])}%")
        m2.metric("range of ranks across those mixes", ordn(stb["best"]) if stb["best"] == stb["worst"] else f"{ordn(stb['best'])}–{ordn(stb['worst'])}")
        if fq and r["id"] in fq["by"]:
            m3.metric(f"of resampled {'synthetic ' if L.demo else ''}seasons keep them in the top three", f"{fmt(fq['by'][r['id']]['top3'])}%")
        st.caption("These are frequencies across tested assumptions, not the probability that this is truly the best player. "
                   "The weight mixes test our assumptions; resampling tests which matches happened to be in the sample.")

smap = (shot_map(L, r) if FEATURES["shotMap"] == "auto" and pos in ("FW", "AM", "FB")
        and (L.ds["meta"].get("capabilities") or {}).get("shotLocations") is not False else None)
if smap:
    with st.container(border=True):
        sh = [x for x in L.ds["shots"] if x[0] == r["id"]]
        st.markdown("#### Shot map")
        st.caption(f"{len(sh)} shots worth {fmt(sum(x[5] for x in sh), 1)} xG, {sum(1 for x in sh if x[6] == 2)} scored. Size shows chance quality.")
        st.plotly_chart(smap, width="stretch", config={"displayModeBar": False})

f1, f2 = st.columns(2, gap="large")
with f1, st.container(border=True):
    st.markdown("#### Season form")
    fig = form(L, r)
    if fig:
        st.plotly_chart(fig, width="stretch", config={"displayModeBar": False})
    else:
        st.caption("Needs player-match records.")
with f2, st.container(border=True):
    st.markdown("#### What this does not tell you")
    for x in ex["limits"]:
        st.markdown(f"- {x}")
