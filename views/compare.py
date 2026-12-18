"""Comparison lab: two or three players in the same role, side by side."""
import html

import pandas as pd
import streamlit as st

from tacticly import state, ui
from tacticly.charts import radar
from tacticly.engine import METRICS, POS, PROCESSES, WEIGHT_GRID, combine, num
from tacticly.model import DIM, fmt, mval, ordn, pc, sgn

ui.page_setup("Comparison lab")
st.markdown("Put two or three players in the same role side by side. The lab shows where each one leads and what that depends on.")
L = state.league()
cmp = [x for x in st.session_state.cmp if L.P(x) and L.P(x)["eligible"]]
pos = L.P(cmp[0])["pos"] if cmp else "FW"
pos = ui.pos_picker("cmp_pos", pos)
co = L.cohort(pos)
cmp = [x for x in cmp if L.P(x)["pos"] == pos]
if len(cmp) < 2:   # start with the leader and the best player from another club
    lead = co[0]
    other = next((r for r in co[1:] if r["p"]["teamId"] != lead["p"]["teamId"]), co[1] if len(co) > 1 else None)
    cmp = [lead["id"]] + ([other["id"]] if other else [])

ids = {r["id"]: f"{r['rank']}. {r['p']['name']} ({r['t']['name']})" for r in co}
chosen = st.multiselect("Players (two or three)", list(ids), default=cmp[:3], format_func=ids.get, max_selections=3, key=f"cmp_sel_{pos}_{'-'.join(cmp[:3])}")
st.session_state.cmp = chosen
if len(chosen) < 2:
    st.info("Choose at least two players.")
    st.stop()
rows = [L.P(x) for x in chosen]

cols = st.columns(len(rows))
for i, (c, r) in enumerate(zip(cols, rows)):
    with c, st.container(border=True):
        iv = L.interval(r)
        st.html(f'<div class="tc-row" style="justify-content:space-between">{ui.avatar_html(r["p"], r["t"], 76)}<div style="flex:1">'
                f'<div><span style="color:{ui.CAT[i]}">■</span> <b>{html.escape(r["p"]["name"])}</b></div><div class="tc-small">{html.escape(r["t"]["name"])}</div>'
                f'<div><span style="font-size:1.8rem;font-weight:700">{fmt(r["cpis"], 1)}</span> <span class="tc-small">{ordn(r["rank"])} of {r["n"]}</span></div>'
                + (f'<div class="tc-small">80% resampling range {fmt(iv["lo"])}–{fmt(iv["hi"])}</div>' if iv else "") + f'</div>{ui.rosette(r, 78)}</div>')

# ---- the trade-off, in words ----
a, b = rows[0], rows[1]
lines = []
best_ips, best_ris = max(rows, key=lambda r: r["ips"]), max(rows, key=lambda r: r["ris"])
if best_ips is best_ris:
    lines.append(f"**{best_ips['p']['name']}** leads on both individual performance (IPS {fmt(best_ips['ips'])}) and team-relative impact "
                 f"(RIS {fmt(best_ris['ris'])}), so the order does not hinge on that choice.")
else:
    lines.append(f"**{best_ips['p']['name']}** is stronger individually (IPS {fmt(best_ips['ips'])}); **{best_ris['p']['name']}** has the larger "
                 f"team-relative impact (RIS {fmt(best_ris['ris'])}). The weights decide between them.")
bt = max(rows, key=lambda r: r["tcs"])
lines.append(f"**{bt['p']['name']}** carries the larger share of their own team's work (TCS {fmt(bt['tcs'])}).")
gaps = [r for r in rows if r["gap"] is not None]
if len(gaps) >= 2:
    g = max(gaps, key=lambda r: r["gap"])
    lines.append(f"Cover matters here: {g['t']['name']} have a {fmt(g['gap'])}-point drop behind {L.sur(g['p'])}.")
ia, ib = L.interval(a), L.interval(b)
if ia and ib:
    overlap = ia["lo"] <= ib["hi"] and ib["lo"] <= ia["hi"]
    lines.append(f"The resampling ranges {'overlap' if overlap else 'do not overlap'} ({fmt(ia['lo'])}–{fmt(ia['hi'])} and {fmt(ib['lo'])}–{fmt(ib['hi'])}), "
                 f"so the {fmt(abs(a['cpis'] - b['cpis']), 1)}-point gap is {'suggestive, not settled' if overlap else 'reasonably clear'}.")
wins = {r["id"]: 0 for r in rows}
for w in WEIGHT_GRID:
    wins[max(rows, key=lambda r: combine(r, w))["id"]] += 1
with st.container(border=True):
    st.markdown("#### The trade-off")
    for x in lines:
        st.markdown(x)
    st.caption(f"Across {len(WEIGHT_GRID)} weight mixes: " + ", ".join(f"{L.sur(r['p'])} ahead in {wins[r['id']]}" for r in rows) + ".")

c1, c2 = st.columns(2, gap="large")
with c1, st.container(border=True):
    st.markdown("#### Role profile")
    st.caption("Positional percentiles. The table below gives the values, because radar areas can exaggerate differences.")
    st.plotly_chart(radar(rows), width="stretch", config={"displayModeBar": False})
with c2, st.container(border=True):
    st.markdown("#### Individual quality against team impact")
    out = ""
    for k in ("ips", "tcs", "ris", "cpis"):
        out += f"<div style='margin-top:10px'><b>{DIM[k]['n'] if k in DIM else 'Contextual impact'}</b></div>"
        out += "".join(ui.metric_bar(r["p"]["name"], fmt(r[k], 1), r[k], ui.CAT[i]) for i, r in enumerate(rows))
    st.html(out)

with st.container(border=True):
    st.markdown("#### Side by side")
    raw = st.segmented_control("Values", ["Per 90", "Season totals"], default="Per 90", key="cmp_raw", required=True) == "Season totals"
    data = {}
    data["Minutes played"] = [f"{fmt(r['p']['minutes'])} ({fmt(r['availableShare'])}%)" for r in rows]
    for k in POS[pos]["ips"]:
        m = METRICS[k]
        if raw and m["kind"] == "per90":
            data[m["label"]] = [fmt(r["p"]["stats"].get(m["f"]), 1) for r in rows]
        else:
            data[m["label"]] = [f"{mval(k, r['metrics'][k]['v'])}  ({ordn(int(r['metrics'][k]['pct']))})" if num(r["metrics"][k].get("pct")) else "n/a" for r in rows]
    for k in POS[pos]["tcs"]:
        data[f"Share of team {PROCESSES[k]['label'].lower()}"] = [pc(r["shares"][k]["v"]) for r in rows]
    if L.tier == "A":
        data["Team xG Difference per 90, on / off"] = [f"{sgn((r['p'].get('participation') or {}).get('onXgd90'), 2)} / {sgn((r['p'].get('participation') or {}).get('offXgd90'), 2)}" for r in rows]
    data["Adjusted participation (coefficient)"] = [sgn(r["participation"], 2) for r in rows]
    data["Replacement gap"] = [sgn(r["gap"]) for r in rows]
    data["Margin over own squad"] = [sgn(r["standout"]) for r in rows]
    data["Evidence"] = [ui.evidence_badge(L.evidence(r)) for r in rows]
    st.dataframe(pd.DataFrame(data, index=[r["p"]["name"] for r in rows]).T, width="stretch")

cols = st.columns(len(rows))
for c, r in zip(cols, rows):
    with c, st.container(border=True):
        top, low = L.top_metrics(r), L.low_metric(r)
        st.markdown(f"#### {L.sur(r['p'])}")
        st.markdown(f"**Stronger:** {', '.join(METRICS[x['k']]['label'].lower() for x in top)}")
        if low:
            st.markdown(f"**Weaker:** {METRICS[low['k']]['label'].lower()} ({ordn(int(low['pct']))} percentile)")
        for x in L.explain(r)["limits"][:2]:
            st.caption(x)
        if st.button("Open profile", key=f"cmp_open_{r['id']}"):
            ui.open_player(r["id"])
