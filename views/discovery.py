"""Discovery: transparent, configurable classification (Essential player, Hidden gem, ...), with the original chart."""
import html

import pandas as pd
import streamlit as st

from tacticly import state, ui
from tacticly.charts import discovery_scatter
from tacticly.engine import POS, POS_KEYS
from tacticly.model import CLS, DEFAULT_CLS, ordn

ui.page_setup("Impact discovery")
st.markdown("Every ranked player gets one label from the rules below. Move a threshold and the labels and the explanations change together.")

if "cls_w" not in st.session_state:
    st.session_state.cls_w = dict(DEFAULT_CLS)
c = st.session_state.cls_w
st.session_state.cls = c
L = state.league(cls=c)
ranked = [r for k in POS_KEYS for r in L.cohort(k)]

left, right = st.columns([1.35, 1], gap="large")
with right, st.container(border=True):
    h1, h2 = st.columns([2, 1])
    h1.markdown("#### Thresholds")
    if h2.button("Restore defaults", type="tertiary"):
        st.session_state.cls_w = dict(DEFAULT_CLS)
        for k in ("cls_basis", "cls_ips", "cls_ris", "cls_gain", "cls_min", "cls_ev"):
            st.session_state.pop(k, None)
        st.rerun()
    c["basis"] = st.segmented_control("Threshold scale", ["pct", "score"], default=c["basis"], key="cls_basis", required=True,
                                      format_func=lambda b: "Percentile within role" if b == "pct" else "Score 0–100",
                                      help="Percentile: 75 means the top quarter of the role. Score: average 50, SD 18, so 75 is about the top 8%.")
    c["ips"] = st.slider("High individual performance (IPS)", 40, 95, c["ips"], 5, key="cls_ips")
    c["ris"] = st.slider("High team-relative impact (RIS)", 40, 95, c["ris"], 5, key="cls_ris")
    c["gain"] = st.slider("Rank Gain for a hidden gem", 1, 10, c["gain"], 1, key="cls_gain")
    c["min"] = st.slider("Minimum playing time (% of club minutes)", 40, 90, c["min"], 5, key="cls_min")
    c["ev"] = st.slider("Evidence checks passed (of 5)", 1, 5, c["ev"], 1, key="cls_ev")
    st.caption("Our starting points, not official requirements. Percentiles are the default because 75 then means the same in every role: the top quarter.")

with left, st.container(border=True):
    st.markdown("#### What the labels mean")
    counts = {}
    for r in ranked:
        k = L.classify(r)["id"]
        counts[k] = counts.get(k, 0) + 1
    st.html("".join(f'<div style="display:grid;grid-template-columns:18px 1fr auto;gap:8px;padding:7px 0;border-bottom:1px solid rgba(128,128,128,.25)">'
                    f'<span style="width:12px;height:12px;border-radius:50%;margin-top:5px;background:{v["c"]}"></span>'
                    f'<span><b>{v["n"]}</b><br><span class="tc-small">{html.escape(L.cls_def(k))}</span></span><b>{counts.get(k, 0)}</b></div>'
                    for k, v in CLS.items()))
    out = sum(1 for r in L.R["byId"].values() if not r["eligible"])
    st.caption(f"Counts are ranked players. Another {out} played too little to be ranked, so they have no label at all.")

with st.container(border=True):
    st.markdown("#### Rank Gain = conventional rank − contextual impact rank")
    st.markdown("18th on conventional numbers and 1st on impact is 18 − 1 = +17. A positive gain means team context moves the player up. "
                "On its own it does not make a hidden gem: a player who climbs from 30th to 20th has gained ten places and is still low. "
                "A gem needs high team-relative impact, individual numbers that do not already stand out, and the gain.")

f1, f2, f3, f4 = st.columns([2.6, 1, 1, .8])
with f1:
    pos = ui.pos_picker("disc_pos", "", include_all=True)
clubs = {t["id"]: t["name"] for t in L.ds["teams"]}
club = f2.selectbox("Club", [""] + list(clubs), format_func=lambda k: clubs.get(k, "All clubs"), key="disc_club")
cat = f3.selectbox("Label", [""] + list(CLS), format_func=lambda k: CLS[k]["n"] if k else "All labels", key="disc_cat")
view = f4.segmented_control("View", ["Chart", "Table"], default="Chart", key="disc_view", required=True)

rows = [r for r in ranked if (not pos or r["pos"] == pos) and (not club or r["p"]["teamId"] == club) and (not cat or L.classify(r)["id"] == cat)]
gems = sorted([r for r in rows if L.classify(r)["id"] == "gem"], key=lambda r: (-r["gain"], -r["ris"]))
sel = st.session_state.get("disc_sel")
if sel not in [r["id"] for r in rows]:
    sel = gems[0]["id"] if gems else (max(rows, key=lambda r: r["cpis"])["id"] if rows else None)
    st.session_state.disc_sel = sel

if not rows:
    st.info("No player matches these filters.")
    st.stop()

g, d = st.columns([1.5, 1], gap="large")
with g:
    if view == "Chart":
        ev = st.plotly_chart(discovery_scatter(rows, sel), width="stretch", on_select="rerun", selection_mode="points",
                             key="disc_chart", config={"displayModeBar": False})
        pts = (ev or {}).get("selection", {}).get("points", []) if ev else []
        if pts and pts[0].get("customdata") and pts[0]["customdata"] != sel:
            st.session_state.disc_sel = pts[0]["customdata"] if isinstance(pts[0]["customdata"], str) else pts[0]["customdata"][0]
            st.rerun()
        st.html(f'<div class="tc-small"><span style="color:{ui.RIS}">●</span> Hidden gems area &nbsp; <span style="color:{ui.GREY}">●</span> Other players '
                f'&nbsp; <span style="color:{ui.ACCENT}">●</span> Selected</div>')
        st.caption(f"{len(rows)} players. Larger dots played more minutes. The chart splits at the positional average (50). "
                   "The labels use the stricter thresholds above, so a player's area and label can differ. Select a dot for the reasons.")
    else:
        order = list(CLS)
        t = sorted(rows, key=lambda r: (order.index(L.classify(r)["id"]), -r["cpis"]))
        df = pd.DataFrame([{"id": r["id"], "Player": r["p"]["name"], "Club": r["t"]["name"], "Role": POS[r["pos"]]["one"],
                            "IPS": r["ips"], "IPS pct": r["ipsPct"], "RIS": r["ris"], "RIS pct": r["risPct"],
                            "Conventional rank": r["rankTrad"], "Impact rank": r["rank"], "Rank Gain": r["gain"] or 0,
                            "Label": L.classify(r)["n"]} for r in t])
        ev = st.dataframe(df, hide_index=True, width="stretch", on_select="rerun", selection_mode="single-row", key="disc_table",
                          column_order=[x for x in df.columns if x != "id"],
                          column_config={"IPS": st.column_config.NumberColumn(format="%.0f"), "RIS": st.column_config.NumberColumn(format="%.0f"),
                                         "IPS pct": st.column_config.NumberColumn(format="%.0f"), "RIS pct": st.column_config.NumberColumn(format="%.0f"),
                                         "Rank Gain": st.column_config.NumberColumn(format="%+d")})
        if ev and ev.selection.rows:
            new = df.iloc[ev.selection.rows[0]]["id"]
            if new != sel:
                st.session_state.disc_sel = new
                st.rerun()

with d:
    s = L.P(sel)
    k = L.classify(s)
    st.html(f'<div class="tc-row">{ui.avatar_html(s["p"], s["t"], 84)}<div><h3 style="margin:0">{html.escape(s["p"]["name"])}</h3>'
            f'<div class="tc-small">{html.escape(s["t"]["name"])}, {POS[s["pos"]]["one"]}</div>'
            f'<div style="margin-top:6px"><span style="color:{k["c"]}">●</span> <b>{k["n"]}</b> &nbsp; <span class="tc-small">{ui.evidence_badge(L.evidence(s))}</span></div></div></div>')
    st.markdown("#### Why this classification?")
    st.html(f'<p class="tc-small">{html.escape(s["p"]["name"])} is classed as <b>{k["n"].lower()}</b>. Rule: {html.escape(L.cls_def(k["id"]))}.</p>' + ui.checks_html(k["checks"]))
    with st.expander("Supporting football evidence"):
        for p in L.explain(s)["points"]:
            st.markdown(f"- {p['t']}")
    b1, b2 = st.columns(2)
    if b1.button("Open profile", type="primary", width="stretch"):
        ui.open_player(s["id"])
    if b2.button("Add to comparison", width="stretch", disabled=s["id"] in st.session_state.cmp):
        st.session_state.cmp = [x for x in st.session_state.cmp if L.P(x) and L.P(x)["pos"] == s["pos"]][:2] + [s["id"]]
        st.toast("Added. Open Compare to see them side by side")
    st.markdown("#### Hidden gems in view")
    if not gems:
        st.caption("No hidden gems in the current view.")
    for r in gems[:5]:
        a, b = st.columns([3, 2])
        a.html(ui.who(r, 34, POS[r["pos"]]["one"]))
        if b.button(f"Rank Gain +{r['gain']} ({ordn(r['rankTrad'])} → {ordn(r['rank'])})", key=f"gem_{r['id']}", type="tertiary"):
            st.session_state.disc_sel = r["id"]
            st.rerun()
