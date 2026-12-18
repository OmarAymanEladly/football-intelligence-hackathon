"""Club intelligence: who does each club's work, and where would it feel an absence?"""
import html

import pandas as pd
import streamlit as st

from tacticly import state, ui
from tacticly.charts import dependency_heatmap, team_trend
from tacticly.engine import MAP_PROCESSES, POS, POS_KEYS, num
from tacticly.model import fmt, ordn, sgn

ui.page_setup("Club intelligence")
st.markdown("Who does each club's work, and where would it feel an absence?")
L = state.league()
teams = {t["id"]: t for t in L.ds["teams"]}
tid = st.segmented_control("Club", list(teams), format_func=lambda k: teams[k]["name"], default=st.session_state.get("club_id") or list(teams)[0],
                           key="club_ctl", required=True)
t = teams[tid]
rows = sorted([r for r in L.R["byId"].values() if r["p"]["teamId"] == tid and r["p"]["minutes"] >= 270],
              key=lambda r: (POS_KEYS.index(r["pos"]), -r["p"]["minutes"]))


def dependency(team_id):
    """Average, over processes, of the largest single-player share."""
    rs = [r for r in L.R["byId"].values() if r["p"]["teamId"] == team_id]
    v = [max((r["shares"][k]["v"] or 0) for r in rs) for k in MAP_PROCESSES[:5] if rs]
    return sum(v) / len(v) if v else 0


deps = sorted((dependency(x) for x in teams), reverse=True)
dep = dependency(tid)

with st.container(border=True):
    a, b, c = st.columns([2.4, 1, 1])
    o = t.get("official")
    a.html(f'<div class="tc-row">{ui.crest(t, 64)}<div><h2 style="margin:0">{html.escape(t["name"])}</h2><div class="tc-small">'
           + (f'Official 2025–26 finish: {ordn(o["position"])}, {o["points"]} points ({o["w"]} won, {o["d"]} drawn, {o["l"]} lost)'
              + (", as one of the top three in the second-phase relegation group" if o.get("group") == "relegation" else "") + ".<br>" if o else "")
           + (f'{"Simulated record used in this demo: " if L.demo else ""}{t["points"]} points, {t["w"]} won, {t["d"]} drawn, {t["l"]} lost' if num(t.get("points")) else "")
           + "</div></div></div>")
    b.metric("Average share held by the busiest player in each process", f"{fmt(100 * dep)}%", help=f"{ordn(deps.index(dep) + 1)} highest of {len(teams)}")
    c.metric("Players in their role's top three", sum(1 for k in POS_KEYS for r in L.cohort(k)[:3] if r["p"]["teamId"] == tid))

with st.container(border=True):
    st.markdown("#### Team dependency map")
    st.caption("Each cell is one player's share of the club's season total. A stronger colour means more of that job runs through them. "
               "Players with 270+ minutes. A dash means under 0.5% or no data.")
    st.plotly_chart(dependency_heatmap(rows), width="stretch", config={"displayModeBar": False})

c1, c2 = st.columns(2, gap="large")
with c1, st.container(border=True):
    st.markdown("#### Where an absence would show most")
    st.caption("Replacement gap for regular players, with their actual cover")
    gap = sorted([r for r in rows if r["eligible"] and r["gap"] is not None], key=lambda r: -r["gap"])[:7]
    mx = max([abs(r["gap"]) for r in gap] or [1])
    st.html("".join(ui.metric_bar(f"{L.sur(r['p'])} ({POS[r['pos']]['one']})", sgn(r["gap"]), 100 * max(r["gap"], 0) / mx, ui.RIS,
                                  f"{len(r['cover'])} cover") for r in gap))
    st.caption("Based on this squad's recorded minutes. It is not a forecast of results without the player.")
with c2, st.container(border=True):
    st.markdown("#### With and without")
    st.caption("Team xG Difference (xG − xGA) per 90, on-pitch minutes against the rest")
    ww = [r for r in rows if r["eligible"] and num((r["p"].get("participation") or {}).get("onXgd90"))]
    if ww and L.tier == "A":
        st.dataframe(pd.DataFrame([{"Player": r["p"]["name"], "With": sgn(r["p"]["participation"]["onXgd90"], 2),
                                    "Without": sgn(r["p"]["participation"]["offXgd90"], 2), "Adjusted": sgn(r["p"]["participation"]["adj"], 2)}
                                   for r in sorted(ww, key=lambda r: -r["p"]["minutes"])[:8]]), hide_index=True, width="stretch")
    else:
        st.caption("Needs line-ups and substitution times (data tier A).")

c3, c4 = st.columns(2, gap="large")
with c3, st.container(border=True):
    st.markdown("#### Season trend")
    st.caption("xG Difference (xG − xGA) in each match. Below the line means the opponent had the better chances.")
    fig = team_trend(L, t)
    if fig:
        st.plotly_chart(fig, width="stretch", config={"displayModeBar": False})
    else:
        st.caption("Needs match records.")
with c4, st.container(border=True):
    st.markdown("#### Strengths and weaknesses")
    st.caption(f"Rank among {len(teams)} clubs, best first")
    m = t.get("matches") or 1

    def rk(f, hi=True):
        v = f(t)
        if not num(v):
            return None
        return 1 + sum(1 for x in teams.values() if num(f(x)) and (f(x) > v if hi else f(x) < v))
    traits = [("Expected goals created (xG) per match", lambda x: x.get("xgFor") / (x.get("matches") or 1) if num(x.get("xgFor")) else None, True, 2),
              ("Expected goals conceded (xGA) per match", lambda x: x.get("xgAgainst") / (x.get("matches") or 1) if num(x.get("xgAgainst")) else None, False, 2),
              ("xG Difference (xG − xGA) per match", lambda x: (x["xgFor"] - x["xgAgainst"]) / (x.get("matches") or 1) if num(x.get("xgFor")) and num(x.get("xgAgainst")) else None, True, 2),
              ("Goals per match", lambda x: x.get("gf") / (x.get("matches") or 1) if num(x.get("gf")) else None, True, 2),
              ("Goals conceded per match", lambda x: x.get("ga") / (x.get("matches") or 1) if num(x.get("ga")) else None, False, 2),
              ("Possession", lambda x: x.get("possession"), True, 0)]
    out = ""
    for label, f, hi, d in traits:
        v, rnk = f(t), rk(f, hi)
        if num(v):
            out += ui.metric_bar(label, sgn(v, d) if "Difference" in label else fmt(v, d), 100 * (len(teams) - rnk + 1) / len(teams), ui.GREY, ordn(rnk))
    st.html(out)
