"""Final Six: the highest team-relative impact player in each positional category."""
import html

import streamlit as st

from tacticly import state, ui
from tacticly.charts import slope
from tacticly.engine import METRICS, POS, POS_KEYS
from tacticly.model import fmt, lc, ordn

ui.page_setup()
L = state.league()
leaders = {k: L.R["leaders"][k] for k in POS_KEYS}

st.title("Six players their clubs leaned on most")
st.markdown("One from each role, chosen by estimated impact on their own team rather than by raw statistics. "
            "These are six positional leaders, not a starting line-up."
            + (" **The statistics in this demo are synthetic.**" if L.demo else ""))

sel_pos = st.session_state.setdefault("home_pos", "FW")
left, right = st.columns([1.65, 1], gap="large")
with left:
    st.html(ui.pitch(L, leaders, leaders[sel_pos]["id"] if leaders.get(sel_pos) else None))
    sel_pos = st.segmented_control("Select a role to see the evidence", POS_KEYS, format_func=lambda k: POS[k]["one"].capitalize(),
                                   default=sel_pos, key="home_pos_ctl", required=True)
    st.session_state.home_pos = sel_pos
    n_el = sum(len(L.cohort(k)) for k in POS_KEYS)
    c = st.session_state.cfg["elig"]
    st.caption(f"{n_el} eligible players from {len(L.ds['teams'])} clubs across {len(L.ds.get('matches') or []) or 'no recorded'} matches. "
               f"Eligible means at least {c['value']}{'% of the club’s minutes' if c['mode'] == 'share' else ' minutes'}. "
               "The six change with the model weights and eligibility rule in the Model lab.")

with right:
    r = leaders.get(sel_pos)
    if not r:
        st.info(f"No eligible {POS[sel_pos]['one']} under the current rules.")
    else:
        ex = L.explain(r)
        with st.container(border=True):
            st.html(f'<div class="tc-row" style="justify-content:space-between">{ui.rosette(r, 84)}'
                    f'<div style="flex:1"><h3 style="margin:0">{html.escape(r["p"]["name"])}</h3><div class="tc-small">{ui.crest(r["t"], 18)} '
                    f'{html.escape(r["t"]["name"])}, {POS[r["pos"]]["one"]}</div></div>'
                    f'<div style="text-align:right"><div style="font-size:2.6rem;font-weight:700;line-height:1">{fmt(r["cpis"])}</div>'
                    f'<div class="tc-small">impact score</div></div></div>')
            st.markdown(f"#### {ex['head']}")
            dot = {"ips": ui.IPS, "tcs": ui.TCS, "ris": ui.RIS}
            st.html("<ul class='tc-pts' style='padding-left:0;list-style:none'>" + "".join(
                f"<li><span style='color:{dot[p['k']]}'>◆</span> {html.escape(p['t'])}</li>" for p in ex["points"]) + "</ul>")
            stb = state.stab(sel_pos)[r["id"]]
            fq = L.resample_freq(sel_pos)
            st.caption(f"Leads the category in {fmt(stb['top1'])}% of 36 weight mixes"
                       + (f" and {fmt(fq['by'][r['id']]['top1'])}% of resampled {'synthetic ' if L.demo else ''}seasons" if fq and r["id"] in fq["by"] else "")
                       + f". Data behind the estimate: {L.evidence(r)['level'].lower()}.")
            b1, b2 = st.columns(2)
            if b1.button("See all evidence", type="primary", width="stretch"):
                ui.open_player(r["id"])
            two = L.cohort(sel_pos)[1] if len(L.cohort(sel_pos)) > 1 else None
            if two and b2.button(f"Compare with {L.sur(two['p'])}", width="stretch"):
                st.session_state.cmp = [r["id"], two["id"]]
                st.switch_page("views/compare.py")

st.divider()
st.subheader("Featured rankings: top ten by role")
st.caption("The ten highest contextual impact scores are on the right, next to where conventional statistics put the same players. "
           "The lines that climb are players the headline numbers miss.")
pos = ui.pos_picker("home_rank_pos", "FW")
g, t = st.columns([1.7, 1], gap="large")
fig, rise, rise_from = slope(L, L, pos)
with g:
    st.plotly_chart(fig, width="stretch", config={"displayModeBar": False})
with t:
    co = L.cohort(pos)
    if len(co) < 10:
        st.info(f"Only {len(co)} {POS[pos]['name'].lower()} are eligible, so all {len(co)} are shown instead of ten.")
    rr = L.P(rise) if rise else None
    if rr and rise_from and rise_from > rr["rank"]:
        st.markdown(f"### {rr['p']['name']} climbs {rise_from - rr['rank']} places")
        st.markdown(f"{ordn(rise_from)} on {' and '.join(lc(METRICS[k]['label']) for k in POS[pos]['trad'])}, "
                    f"{ordn(rr['rank'])} of {rr['n']} on estimated impact.")
        sh = L.top_share(rr)
        if sh:
            st.markdown(f"{rr['t']['name']} route {ui.share_pct(sh['v'])} of their {ui.PROCESSES[sh['k']]['d']} through this one player.")
    st.caption(POS[pos]["why"])
    if st.button(f"Full {POS[pos]['one']} rankings"):
        st.session_state.rk_pos = pos
        st.switch_page("views/rankings.py")
