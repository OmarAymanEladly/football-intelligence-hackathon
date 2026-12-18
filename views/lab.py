"""Model lab: change the assumptions and see which conclusions hold."""
import html

import pandas as pd
import streamlit as st

from tacticly import state, ui
from tacticly.charts import slope, weight_triangle
from tacticly.engine import METRICS, POS, POS_KEYS, WEIGHT_GRID, num, spearman
from tacticly.model import PRESETS, fmt, mean_or_none, norm_w

ui.page_setup("Model lab")
st.markdown("Every score rests on choices. Change them here and watch which conclusions hold. "
            "Changes apply across the whole platform until you restore the default.")
cfg = st.session_state.cfg

ctl, out = st.columns([1, 2.6], gap="large")
with ctl, st.container(border=True):
    h1, h2 = st.columns([1.4, 1])
    h1.markdown("#### Assumptions")
    if h2.button("Restore default", type="tertiary"):
        state.reset_model()
        for k in list(st.session_state):
            if k.startswith("lab_"):
                del st.session_state[k]
        st.rerun()

    def apply_preset():
        k = st.session_state.lab_preset
        st.session_state.preset = k
        cfg["w"] = dict(PRESETS[k]["w"])
        for x in ("ips", "tcs", "ris"):
            st.session_state[f"lab_w_{x}"] = 33 if cfg["w"][x] <= 1 else cfg["w"][x]
    st.radio("Preset", list(PRESETS), format_func=lambda k: f"{PRESETS[k]['name']}", key="lab_preset",
             index=list(PRESETS).index(st.session_state.preset) if st.session_state.preset in PRESETS else 0, on_change=apply_preset,
             captions=[PRESETS[k]["d"] for k in PRESETS])
    for k, lab in (("ips", "Individual performance"), ("tcs", "Team contribution"), ("ris", "Team-relative impact")):
        v = st.slider(lab, 0, 100, int(33 if cfg["w"][k] <= 1 else cfg["w"][k]), 5, key=f"lab_w_{k}")
        if v != (33 if cfg["w"][k] <= 1 else cfg["w"][k]):
            cfg["w"][k] = v
            st.session_state.preset = "custom"
    if sum(cfg["w"].values()) == 0:
        cfg["w"] = {"ips": 1, "tcs": 1, "ris": 1}
        st.caption("All three were zero, so they count equally.")
    n = norm_w(cfg["w"])
    st.caption(f"Weights are always rescaled to total 100%: {fmt(n['ips'])} / {fmt(n['tcs'])} / {fmt(n['ris'])}.")
    mode = st.segmented_control("Minimum playing time", ["share", "minutes"], default=cfg["elig"]["mode"], key="lab_elig_mode", required=True,
                                format_func=lambda m: "Share of club minutes" if m == "share" else "Minutes")
    if mode != cfg["elig"]["mode"]:
        cfg["elig"] = {"mode": mode, "value": 40 if mode == "share" else 900}
        st.session_state.pop("lab_elig", None)
    if mode == "share":
        cfg["elig"]["value"] = st.slider("Share of the club's minutes (%)", 10, 80, cfg["elig"]["value"], 5, key="lab_elig")
    else:
        cfg["elig"]["value"] = st.slider("Minutes", 200, 1800, cfg["elig"]["value"], 50, key="lab_elig")
    with st.expander("Inside the dimensions"):
        for k, lab in (("participation", "RIS: participation"), ("gap", "RIS: replacement gap"), ("standout", "RIS: margin over squad")):
            cfg["ris"][k] = st.slider(lab, 0, 100, cfg["ris"][k], 5, key=f"lab_r_{k}")
        cfg["shareWeight"] = st.slider("TCS: share against adjusted rate", 0, 100, cfg["shareWeight"], 5, key="lab_share")
        cfg["k"] = st.slider("Reliability shrinkage (minutes)", 0, 900, cfg["k"], 50, key="lab_k")

B, C = state.base(), state.league()
with out:
    keep = sum(1 for k in POS_KEYS if (B.R["leaders"][k] or {}).get("id") == (C.R["leaders"][k] or {}).get("id"))
    st.markdown(f"#### Final Six under these assumptions &nbsp; <span class='tc-small'>{'All six match the default model' if keep == 6 else f'{keep} of 6 match the default model'}</span>",
                unsafe_allow_html=True)
    cols = st.columns(6)
    for c, k in zip(cols, POS_KEYS):
        r, b = C.R["leaders"][k], B.R["leaders"][k]
        with c:
            if r:
                ch = r["id"] != (b or {}).get("id")
                st.html(f'<div style="display:grid;justify-items:start;gap:4px;padding:10px;border-radius:10px;border:{"2px solid " + ui.ACCENT if ch else "1px solid rgba(128,128,128,.3)"}">'
                        f'{ui.avatar_html(r["p"], r["t"], 52)}<b>{html.escape(r["p"]["name"])}</b><span class="tc-small">{POS[k]["one"]}<br>{fmt(r["cpis"], 1)}</span>'
                        + (f'<span class="tc-small">Replaces {html.escape(b["p"]["name"])}</span>' if ch and b else "") + "</div>")
            else:
                st.caption(f"No eligible {POS[k]['one']}")

    def rho(f, g):
        v = []
        for k in POS_KEYS:
            a = [r for r in C.cohort(k) if num(f(r)) and num(g(r))]
            x = spearman([f(r) for r in a], [g(r) for r in a])
            if num(x):
                v.append(x)
        return mean_or_none(v)
    m1, m2, m3 = st.columns(3)
    m1.metric("Rank agreement with the default model", fmt(rho(lambda r: r["cpis"], lambda r: (B.P(r["id"]) or {}).get("cpis")), 2),
              help="Spearman, averaged over the six roles; 1 is identical")
    m2.metric("Rank agreement with conventional statistics", fmt(rho(lambda r: r["cpis"], lambda r: r["trad"]), 2))
    pos = ui.pos_picker("lab_pos", "DM")
    m3.metric(f"Eligible {POS[pos]['name'].lower()}", len(C.cohort(pos)))

    g1, g2 = st.columns([1.3, 1], gap="large")
    st_ = state.stab(pos)
    co = C.cohort(pos)
    with g1, st.container(border=True):
        st.markdown("#### Weight map")
        st.caption("Every point in the triangle is a mix of the three dimensions; the colour shows who leads there. The dark dot is the current mix. "
                   "Percentages are shares of the whole triangle, including mixes where a dimension counts for almost nothing.")
        fig, area = weight_triangle(C, pos, cfg["w"], (B.R["leaders"][pos] or {}).get("id"))
        st.plotly_chart(fig, width="stretch", config={"displayModeBar": False})
    with g2, st.container(border=True):
        st.markdown("#### Who stays near the top?")
        st.caption(f"Share of scenarios in the top three. “Weight mixes” changes our assumptions; “Resampled” changes which "
                   f"{'synthetic ' if C.demo else ''}matches were played.")
        fq = C.resample_freq(pos)
        rows = sorted(co, key=lambda r: (-st_[r["id"]]["top3"], r["rank"]))[:10]
        st.dataframe(pd.DataFrame([{"Player": f"{r['rank']}. {r['p']['name']}", "Weight mixes": st_[r["id"]]["top3"],
                                    "Resampled": fq["by"].get(r["id"], {}).get("top3") if fq else None} for r in rows]),
                     hide_index=True, width="stretch",
                     column_config={"Weight mixes": st.column_config.ProgressColumn(min_value=0, max_value=100, format="%.0f%%"),
                                    "Resampled": st.column_config.NumberColumn(format="%.0f%%")})
        lead = co[0]
        t1 = st_[lead["id"]]["top1"]
        st.caption(f"{lead['p']['name']} leads {fmt(t1)}% of the {len(WEIGHT_GRID)} mixes: "
                   f"{'a robust pick' if t1 >= 85 else 'usually first, but the weights matter' if t1 >= 50 else 'a pick that depends on the weights'}. "
                   "A frequency across assumptions, not a probability of being the best. The mixes are every 10-point step with at least 10% on each "
                   f"dimension, so this differs from the area on the weight map ({fmt(area.get(lead['id'], 0))}%).")

    g3, g4 = st.columns(2, gap="large")
    with g3, st.container(border=True):
        custom = state.is_custom()
        st.markdown(f"#### {'Default model to current model' if custom else 'Conventional statistics to impact'}")
        fig = (slope(B, C, pos, "rank", "rank", "Default model", "Current model") if custom else slope(C, C, pos))[0]
        st.plotly_chart(fig, width="stretch", config={"displayModeBar": False})
    with g4, st.container(border=True):
        st.markdown("#### Take one metric away")
        st.caption("One role metric is dropped, the remaining weights are rescaled to 100%, and every score is recalculated. "
                   "Rank agreement is Spearman's correlation with the full model.")
        abl = []
        for k in POS[pos]["ips"]:
            R = state.score({**cfg, "drop": k})
            a = R["ranks"][pos]
            ldr = a[0] if a else None
            abl.append({"Without": METRICS[k]["label"],
                        "Leader": "unchanged" if ldr and ldr["id"] == lead["id"] else (ldr["p"]["name"] if ldr else "none"),
                        "Rank agreement": spearman([r["cpis"] for r in a], [C.P(r["id"])["cpis"] for r in a])})
        st.dataframe(pd.DataFrame(abl), hide_index=True, width="stretch",
                     column_config={"Rank agreement": st.column_config.NumberColumn(format="%.2f")})
