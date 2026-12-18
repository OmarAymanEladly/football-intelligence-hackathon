"""Plotly charts. Each function takes scored rows and returns a figure; no Streamlit calls here."""
from __future__ import annotations

import plotly.graph_objects as go

from .engine import MAP_PROCESSES, METRICS, POS, PROCESSES, combine, num, weight_map
from .model import fmt, ini, ordn, pc, sgn
from .ui import ACCENT, CAT, GREY, IPS, RIS, TCS

FONT = dict(family="Source Sans Pro, Segoe UI, sans-serif", size=13)


def _base(fig, h=420, **kw):
    lay = dict(height=h, margin=dict(l=10, r=10, t=30, b=10), font=FONT, paper_bgcolor="rgba(0,0,0,0)",
               plot_bgcolor="rgba(0,0,0,0)", showlegend=False)
    fig.update_layout(**{**lay, **kw})
    return fig


def discovery_scatter(rows, sel=None):
    """The original Discovery chart: IPS score against RIS score, split at the positional average (50).
    Red = the hidden-gems area (below average individually, above average team-relative impact)."""
    fig = go.Figure()
    fig.add_shape(type="rect", x0=0, x1=50, y0=50, y1=100, fillcolor=RIS, opacity=.09, line_width=0, layer="below")
    for v in (50,):
        fig.add_shape(type="line", x0=v, x1=v, y0=0, y1=100, line=dict(dash="dash", width=1.2, color="#888"))
        fig.add_shape(type="line", x0=0, x1=100, y0=v, y1=v, line=dict(dash="dash", width=1.2, color="#888"))
    for t, x, y, a in (("Hidden gems", 1.5, 97, "left"), ("Essential stars", 98.5, 97, "right"),
                       ("Lower estimated impact", 1.5, 3, "left"), ("Strong individuals", 98.5, 3, "right")):
        fig.add_annotation(x=x, y=y, text=f"<b>{t}</b>", showarrow=False, xanchor=a, font=dict(size=15))
    gem = [r for r in rows if r["ips"] < 50 and r["ris"] >= 50]
    rest = [r for r in rows if not (r["ips"] < 50 and r["ris"] >= 50)]
    for grp, col in ((rest, GREY), (gem, RIS)):
        fig.add_trace(go.Scatter(
            x=[r["ips"] for r in grp], y=[r["ris"] for r in grp], mode="markers", customdata=[r["id"] for r in grp],
            marker=dict(size=[11 + 6 * (r["availableShare"] or 0) / 100 for r in grp], color=col, line=dict(width=1.5, color="rgba(255,255,255,.7)")),
            hovertext=[f"<b>{r['p']['name']}</b>, {r['t']['name']}<br>{POS[r['pos']]['one']}<br>IPS {fmt(r['ips'])} · RIS {fmt(r['ris'])} · Impact {fmt(r['cpis'], 1)}" for r in grp],
            hoverinfo="text"))
    s = next((r for r in rows if r["id"] == sel), None)
    if s:
        fig.add_trace(go.Scatter(x=[s["ips"]], y=[s["ris"]], mode="markers+text", text=[s["p"]["name"].split(" ")[-1]],
                                 textposition="middle left" if s["ips"] > 75 else "middle right", customdata=[s["id"]],
                                 marker=dict(size=18, color=ACCENT, line=dict(width=2, color="#fff")), hoverinfo="skip",
                                 textfont=dict(size=13)))
    _base(fig, 560)
    fig.update_xaxes(range=[0, 100], dtick=25, title="Individual performance (IPS), 50 = positional average", gridcolor="rgba(128,128,128,.18)", zeroline=False)
    fig.update_yaxes(range=[0, 100], dtick=25, title="Team-relative impact (RIS)", gridcolor="rgba(128,128,128,.18)", zeroline=False)
    return fig


def slope(L_from, L_to, pos, from_key="rankTrad", to_key="rank", a="Conventional statistics", b="Contextual impact", n=10):
    """Rank movement for the top n of the target ranking."""
    show = sorted(L_to.cohort(pos), key=lambda r: r[to_key])[:n]
    left = [(r, (L_from.P(r["id"]) or {}).get(from_key)) for r in show]
    left = sorted([x for x in left if x[1]], key=lambda x: x[1])
    rise = max(left, key=lambda x: x[1] - x[0][to_key])[0]["id"] if left else None
    lead = show[0]["id"] if show else None
    fig = go.Figure()
    for i, (r, f) in enumerate(left):
        j = [x["id"] for x in show].index(r["id"])
        col = ACCENT if r["id"] == lead else RIS if r["id"] == rise else GREY
        hi = r["id"] in (lead, rise)
        fig.add_trace(go.Scatter(x=[0, 1], y=[-i, -j], mode="lines+markers", line=dict(color=col, width=3 if hi else 2, shape="spline"),
                                 opacity=1 if hi else .65, marker=dict(size=8), hovertext=f"{r['p']['name']}, {r['t']['name']}<br>{ordn(f)} → {ordn(r[to_key])}",
                                 hoverinfo="text", customdata=[r["id"], r["id"]]))
        fig.add_annotation(x=0, y=-i, text=f"{'<b>' if hi else ''}{ini(r['p'])}  {f}{'</b>' if hi else ''}", xanchor="right", xshift=-10, showarrow=False)
        fig.add_annotation(x=1, y=-j, text=f"{'<b>' if hi else ''}{r[to_key]}  {ini(r['p'])}, {r['t']['name']}{'</b>' if hi else ''}", xanchor="left", xshift=10, showarrow=False)
    fig.add_annotation(x=0, y=1, text=a, xanchor="right", xshift=-10, showarrow=False, font=dict(size=12, color="#888"))
    fig.add_annotation(x=1, y=1, text=b, xanchor="left", xshift=10, showarrow=False, font=dict(size=12, color="#888"))
    _base(fig, 34 * len(show) + 60, margin=dict(l=170, r=230, t=20, b=10))
    fig.update_xaxes(visible=False, range=[-.02, 1.02])
    fig.update_yaxes(visible=False, range=[-len(show) + .5, 1.6])
    rise_from = next((f for r, f in left if r["id"] == rise), None)
    return fig, rise, rise_from


def weight_triangle(L, pos, current_w, base_leader=None):
    """Leader at every mix of the three weights (676 equal cells). Percentages are areas of the whole triangle."""
    co = L.cohort(pos)
    cells = weight_map(co)
    cnt = {}
    for c in cells:
        cnt[c["id"]] = cnt.get(c["id"], 0) + 1
    order = [k for k, _ in sorted(cnt.items(), key=lambda x: -x[1])]
    top = list(dict.fromkeys(([base_leader] if base_leader in cnt else []) + order))[:3]
    col = {pid: CAT[i] for i, pid in enumerate(top)}
    fig = go.Figure()
    for pid in top + ["__other"]:
        cs = [c for c in cells if (c["id"] == pid if pid != "__other" else c["id"] not in top)]
        if not cs:
            continue
        name = L.P(pid)["p"]["name"] if pid != "__other" else "Others"
        fig.add_trace(go.Scatterternary(a=[c["ris"] for c in cs], b=[c["ips"] for c in cs], c=[c["tcs"] for c in cs], mode="markers",
                                        marker=dict(symbol="triangle-up", size=11, color=col.get(pid, GREY), line_width=0),
                                        name=f"{name} {fmt(100 * len(cs) / len(cells))}%", hoverinfo="name"))
    t = sum(current_w.values())
    fig.add_trace(go.Scatterternary(a=[current_w["ris"] / t], b=[current_w["ips"] / t], c=[current_w["tcs"] / t], mode="markers",
                                    marker=dict(size=15, color="#111A33", line=dict(width=3, color="#fff")), name="Current mix", hoverinfo="name"))
    _base(fig, 470, showlegend=True, legend=dict(orientation="h", y=-.08), margin=dict(l=70, r=70, t=40, b=10))
    fig.update_layout(ternary=dict(aaxis=dict(title="All team-relative", showticklabels=False), baxis=dict(title="All individual", showticklabels=False),
                                   caxis=dict(title="All contribution", showticklabels=False), bgcolor="rgba(0,0,0,0)"))
    return fig, {pid: 100 * cnt[pid] / len(cells) for pid in cnt}


def radar(rows):
    keys = list(POS[rows[0]["pos"]]["ips"])
    lab = [METRICS[k]["label"].replace("Expected goals (xG)", "xG").replace("Expected assists (xA)", "xA") for k in keys]
    fig = go.Figure()
    for i, r in enumerate(rows):
        v = [r["metrics"][k].get("pct") or 0 for k in keys]
        fig.add_trace(go.Scatterpolar(r=v + v[:1], theta=lab + lab[:1], fill="toself", name=r["p"]["name"], line=dict(color=CAT[i], width=2), opacity=.85,
                                      hovertext=[f"{r['p']['name']}<br>{METRICS[k]['label']}: {fmt(r['metrics'][k].get('v'), 2)}<br>Percentile {fmt(r['metrics'][k].get('pct'))}" for k in keys + keys[:1]],
                                      hoverinfo="text"))
    _base(fig, 430, showlegend=True, legend=dict(orientation="h", y=-.1))
    fig.update_layout(polar=dict(radialaxis=dict(range=[0, 100], showticklabels=False, gridcolor="rgba(128,128,128,.25)"),
                                 angularaxis=dict(gridcolor="rgba(128,128,128,.25)"), bgcolor="rgba(0,0,0,0)"))
    return fig


def dependency_heatmap(rows):
    names = [f"{r['pos']}  {r['p']['name']}" for r in rows]
    z = [[r["shares"][k]["v"] * 100 if num(r["shares"][k]["v"]) else None for k in MAP_PROCESSES] for r in rows]
    txt = [[pc(r["shares"][k]["v"]) if num(r["shares"][k]["v"]) and r["shares"][k]["v"] >= .005 else "–" for k in MAP_PROCESSES] for r in rows]
    fig = go.Figure(go.Heatmap(z=z, x=[PROCESSES[k]["label"] for k in MAP_PROCESSES], y=names, text=txt, texttemplate="%{text}",
                               colorscale=[[0, "rgba(240,100,60,0.05)"], [1, "rgba(220,80,40,0.95)"]], showscale=False, xgap=3, ygap=3,
                               hovertemplate="%{y}<br>%{x}: %{text}<extra></extra>"))
    _base(fig, 28 * len(rows) + 70, margin=dict(l=10, r=10, t=40, b=10))
    fig.update_yaxes(autorange="reversed")
    fig.update_xaxes(side="top")
    return fig


def form(L, r):
    pm = L.ds.get("playerMatches", {}).get(r["id"]) or []
    ms = L.ds.get("matches", [])
    if not pm or not ms:
        return None
    by = {m[0]: m for m in pm}
    team = [i for i, m in enumerate(ms) if r["p"]["teamId"] in (m["home"], m["away"])]
    xs, ys, cols, avg, run = [], [], [], [], []
    for i in team:
        x = by.get(i)
        xs.append(ms[i]["md"])
        ys.append(x[2] if x else None)
        cols.append(IPS if x and x[1] >= 45 else "rgba(76,141,255,.35)")
        if x:
            run.append(x[2])
        avg.append(sum(run[-5:]) / len(run[-5:]) if len(run) >= 3 else None)
    fig = go.Figure(go.Bar(x=xs, y=ys, marker_color=cols, name="Match index", hovertemplate="Round %{x}: %{y}<extra></extra>"))
    fig.add_trace(go.Scatter(x=xs, y=avg, mode="lines", line=dict(color=ACCENT, width=2), name="Average of last five", hoverinfo="skip"))
    fig.add_hline(y=50, line_dash="dash", line_color="#888")
    _base(fig, 260, showlegend=True, legend=dict(orientation="h", y=-.25))
    fig.update_yaxes(range=[0, 100], title="Match index")
    fig.update_xaxes(title="Round")
    return fig


def team_trend(L, t):
    ms = [m for m in L.ds.get("matches", []) if t["id"] in (m["home"], m["away"])]
    if not ms:
        return None
    d = [(m["hxg"] - m["axg"]) if m["home"] == t["id"] else (m["axg"] - m["hxg"]) for m in ms]
    fig = go.Figure(go.Bar(x=list(range(1, len(d) + 1)), y=d, marker_color=[IPS if v >= 0 else RIS for v in d],
                           hovertemplate="Match %{x}: xG Difference %{y:+.2f}<extra></extra>"))
    _base(fig, 260)
    fig.update_yaxes(title="xG Difference (xG − xGA)")
    fig.update_xaxes(title="Match, in order")
    return fig


__all__ = ["discovery_scatter", "slope", "weight_triangle", "radar", "dependency_heatmap", "form", "team_trend", "IPS", "TCS", "sgn", "combine"]


def shot_map(L, r):
    """Shots with real coordinates only ([pid, matchIdx, minute, x 0-105 along the pitch, y 0-68, xG, outcome 0/1/2]).
    Never drawn from invented positions; returns None when the data has no located shots for this player."""
    sh = [s for s in (L.ds.get("shots") or []) if s[0] == r["id"]]
    if not sh:
        return None
    fig = go.Figure()
    for o, name, col, op in ((0, "Off target", IPS, .25), (1, "On target", IPS, .7), (2, "Goal", ACCENT, .95)):
        g = [s for s in sh if s[6] == o]
        fig.add_trace(go.Scatter(x=[s[4] for s in g], y=[s[3] for s in g], mode="markers", name=name,
                                 marker=dict(size=[8 + 30 * s[5] ** .5 for s in g], color=col, opacity=op, line=dict(width=1.5, color="#fff")),
                                 hovertext=[f"Minute {s[2]} · xG {fmt(s[5], 2)} · {name.lower()}" for s in g], hoverinfo="text"))
    for x0, x1, y0 in ((13.84, 54.16, 88.5), (24.84, 43.16, 99.5)):
        fig.add_shape(type="rect", x0=x0, x1=x1, y0=y0, y1=105, line=dict(color="#888", width=1))
    _base(fig, 320, showlegend=True, legend=dict(orientation="h", y=-.08))
    fig.update_xaxes(visible=False, range=[0, 68])
    fig.update_yaxes(visible=False, range=[60, 106], scaleanchor="x")
    return fig
