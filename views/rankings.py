"""Rankings: top ten by role in four ranking types, with filters and View all."""
import pandas as pd
import streamlit as st

from tacticly import state, ui
from tacticly.assets import avatar_uri
from tacticly.engine import METRICS, POS
from tacticly.model import LENS, PRESETS, lc, norm_w, ordn

ui.page_setup("Player impact rankings")
L = state.league()
pos = ui.pos_picker("rk_pos", "FW")
st.caption(POS[pos]["why"])

c1, c2, c3, c4 = st.columns([1.6, 1.1, 1.1, 1])
lens = c1.segmented_control("Rank by", list(LENS), format_func=lambda k: LENS[k]["n"], default="cpis", key="rk_lens", required=True)
q = c2.text_input("Player", placeholder="Name", key="rk_q")
clubs = {t["id"]: t["name"] for t in L.ds["teams"]}
club = c3.selectbox("Club", [""] + list(clubs), format_func=lambda k: clubs.get(k, "All clubs"), key="rk_club")
ev = c4.selectbox("Evidence", ["", "Strong", "Moderate", "Limited"], format_func=lambda k: k or "Any", key="rk_ev")
c5, c6 = st.columns([1, 2])
min_share = c5.slider("Played at least (% of club minutes)", 0, 100, 0, 5, key="rk_min")
extra = c6.selectbox("Extra metric column", [""] + list(POS[pos]["ips"]), format_func=lambda k: METRICS[k]["label"] if k else "None", key="rk_metric")

allr = L.cohort(pos)
key = LENS[lens]["rank"]
rows = sorted([r for r in allr if r.get(key)], key=lambda r: r[key])
rows = [r for r in rows if (not q or q.lower() in r["p"]["name"].lower()) and (not club or r["p"]["teamId"] == club)
        and (r["availableShare"] or 0) >= min_share and (not ev or L.evidence(r)["level"] == ev)]
total = len(rows)
show_all = st.session_state.get("rk_all", False)
shown = rows if show_all else rows[:10]

risers = sorted([r for r in allr if (r.get("gain") or 0) >= 5], key=lambda r: -r["gain"])[:2]
if risers and lens == "cpis":
    st.caption("Underrated by headline numbers: " + "; ".join(f"**{r['p']['name']}** ({ordn(r['rankTrad'])} → {ordn(r['rank'])})" for r in risers))

df = pd.DataFrame([{
    "id": r["id"], "Rank": r[key], "": avatar_uri(r["p"], r["t"]), "Player": r["p"]["name"], "Club": r["t"]["name"],
    "Impact": r["cpis"], "IPS": r["ips"], "TCS": r["tcs"], "RIS": r["ris"],
    "Rank Gain": r.get("gain"), "Minutes": r["p"]["minutes"], "Conventional": r["trad"],
    "Evidence": ui.evidence_badge(L.evidence(r)),
    **({METRICS[extra]["label"]: r["metrics"][extra]["v"]} if extra else {}),
} for r in shown])
if df.empty:
    st.info("No player matches these filters.")
else:
    ev_sel = st.dataframe(
        df, hide_index=True, width="stretch", on_select="rerun", selection_mode="single-row", key=f"rk_table_{pos}_{lens}",
        column_order=[c for c in df.columns if c != "id"], row_height=46,
        column_config={
            "": st.column_config.ImageColumn("", width=48),
            "Impact": st.column_config.ProgressColumn("Impact", min_value=0, max_value=100, format="%.0f"),
            "IPS": st.column_config.ProgressColumn("IPS", min_value=0, max_value=100, format="%.0f", help="Individual performance"),
            "TCS": st.column_config.ProgressColumn("TCS", min_value=0, max_value=100, format="%.0f", help="Team contribution"),
            "RIS": st.column_config.ProgressColumn("RIS", min_value=0, max_value=100, format="%.0f", help="Team-relative impact"),
            "Rank Gain": st.column_config.NumberColumn("vs conventional", format="%+d", help="Rank Gain: conventional rank minus impact rank"),
            "Minutes": st.column_config.NumberColumn(format="%d"),
            "Conventional": st.column_config.NumberColumn(format="%.0f", help="Average season percentile of the two headline statistics"),
        })
    if ev_sel and ev_sel.selection.rows:
        ui.open_player(df.iloc[ev_sel.selection.rows[0]]["id"])
    st.caption("Select a row to open the player's profile.")

if total > 10:
    st.button("Show the top ten only" if show_all else f"View all {total} players", key="rk_all_btn",
              on_click=lambda: st.session_state.update(rk_all=not show_all))
elif total < 10:
    if total < len(allr):
        st.info(f"{total} of {len(allr)} eligible players match the filters, so fewer than ten are shown.")
    else:
        c = st.session_state.cfg["elig"]
        st.info(f"Only {len(allr)} {POS[pos]['name'].lower()} are eligible, so all {len(allr)} are shown instead of ten. "
                f"The others played less than the eligibility rule asks for ({c['value']}{'% of club minutes' if c['mode'] == 'share' else ' minutes'}).")

w = norm_w(st.session_state.cfg["w"])
st.caption(f"Showing {'the top ' if not show_all and total > 10 else ''}{len(shown)} of {len(allr)} eligible {POS[pos]['name'].lower()}. "
           "Ranks and percentiles always use all eligible players, so filtering never changes a score. Impact ties go to the higher RIS, "
           "then more minutes; the other rankings use minutes only. The conventional baseline averages two season percentiles for this role: "
           f"{' and '.join(lc(METRICS[k]['label']) for k in POS[pos]['trad'])}. Model: {PRESETS.get(st.session_state.preset, {}).get('name', 'Custom')}, "
           f"{w['ips']:.0f}/{w['tcs']:.0f}/{w['ris']:.0f}.")
