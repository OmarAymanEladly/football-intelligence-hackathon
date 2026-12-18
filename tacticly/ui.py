"""Shared page pieces: CSS, the demo notice, player links, and small HTML components (rosette, bars, pitch).

Colour meaning is fixed across the product: blue = individual performance, green = team contribution,
red = team-relative impact.
"""
from __future__ import annotations

import html
import math

import streamlit as st

from . import state
from .assets import avatar_html, crest_html, svg_img
from .engine import METRICS, POS, POS_KEYS, PROCESSES, num
from .model import BRAND, DEMO_NOTICE, PRESETS, fmt, mval, norm_w, pc

IPS, TCS, RIS, ACCENT, GREY = "#4C8DFF", "#2FB383", "#F0643C", "#E9A52B", "#7C87A8"
CAT = ["#C9901A", "#9A6BEA", "#1F9FB5"]   # up to three compared players, in a fixed order

CSS = """
<style>
.tc-av{position:relative;display:inline-block;flex:none;vertical-align:middle}
.tc-ph{position:absolute;inset:0;border-radius:50%;overflow:hidden;display:grid;place-items:center;font-weight:700;
  box-shadow:0 0 0 1.5px rgba(128,128,128,.35)}
.tc-row{display:flex;gap:14px;align-items:center}
.tc-small{font-size:.86rem;opacity:.75}
.tc-bar{height:8px;border-radius:4px;background:rgba(128,128,128,.22);overflow:hidden;flex:1}
.tc-bar i{display:block;height:100%;border-radius:4px}
.tc-mb{display:grid;grid-template-columns:minmax(120px,38%) 1fr 92px;gap:12px;align-items:center;padding:5px 0;font-size:.92rem}
.tc-mb .r{text-align:right;line-height:1.15}.tc-mb .r small{display:block;opacity:.65;font-size:.78rem}
.tc-pitch{position:relative;aspect-ratio:105/68;border-radius:12px;background:rgba(47,179,131,.10);border:1px solid rgba(128,128,128,.25);
  overflow:hidden;margin-bottom:8px}
.tc-pitch svg.lines{position:absolute;inset:0;width:100%;height:100%}
.tc-node{position:absolute;transform:translate(-50%,-50%);display:grid;justify-items:center;text-align:center;width:150px;line-height:1.2;text-decoration:none;color:inherit}
.tc-node b{font-size:.95rem;margin-top:4px}.tc-node span.s{font-size:.78rem;opacity:.75}
.tc-node .sc{position:absolute;top:-4px;right:22px;background:#111A33;color:#fff;font-weight:700;font-size:.82rem;padding:3px 6px;border-radius:5px}
.tc-check{display:flex;gap:8px;padding:3px 0;font-size:.92rem}.tc-check b{width:16px;flex:none}
.tc-ok{color:#2FA37A}.tc-no{color:#D9583A}
.tc-pts li{margin:4px 0}
@media (max-width:700px){.tc-node{width:96px}.tc-node b{font-size:.8rem}.tc-node span.s{display:none}.tc-mb{grid-template-columns:1fr 1fr 70px}}
</style>
"""


def page_setup(title=None):
    """Run at the top of every page: state, CSS, and the persistent demo notice."""
    state.init()
    st.html(CSS)
    if state.is_demo():
        st.warning(state.dataset()["meta"].get("notice") or DEMO_NOTICE, icon=":material/science:")
    if title:
        st.title(title)


def lens_of_model():
    w = norm_w(st.session_state.cfg["w"])
    name = PRESETS.get(st.session_state.preset, {}).get("name", "Custom")
    return f"{name}, {fmt(w['ips'])} / {fmt(w['tcs'])} / {fmt(w['ris'])}"


def open_player(pid):
    st.switch_page("views/player.py", query_params={"id": pid})


def player_button(r, key, label=None):
    if st.button(label or r["p"]["name"], key=key, type="tertiary"):
        open_player(r["id"])


def bar(v, colour, width=None):
    v = max(0, min(100, v)) if num(v) else 0
    return f'<div class="tc-bar"{f" style=width:{width}" if width else ""}><i style="width:{v:.1f}%;background:{colour}"></i></div>'


def metric_bar(label, value_txt, pct, colour, sub=None):
    return (f'<div class="tc-mb"><span>{html.escape(label)}</span>{bar(pct, colour)}'
            f'<span class="r">{value_txt}{f"<small>{sub}</small>" if sub else ""}</span></div>')


def checks_html(checks):
    out = ""
    for c in checks:
        need = f' <span class="tc-small">({html.escape(c["need"])})</span>' if c.get("need") else ""
        out += (f'<div class="tc-check"><b class="{"tc-ok" if c["ok"] else "tc-no"}">{"✓" if c["ok"] else "✕"}</b>'
                f'<span>{html.escape(c["t"])}{need}</span></div>')
    return out


def evidence_badge(e):
    return "▮" * e["n"] + "▯" * (5 - e["n"]) + f" {e['level']}"


def _polar(cx, cy, r, a):
    return cx + r * math.sin(a), cy - r * math.cos(a)


def _arc(cx, cy, r, a0, a1):
    x0, y0 = _polar(cx, cy, r, a0)
    x1, y1 = _polar(cx, cy, r, a1)
    return f"M{x0:.1f} {y0:.1f}A{r} {r} 0 {1 if a1 - a0 > math.pi else 0} 1 {x1:.1f} {y1:.1f}"


def rosette(r, size=120):
    """Impact Fingerprint: petals = role metrics (percentile), inner ring = team process shares,
    outer ring = team-relative evidence."""
    keys = list(POS[r["pos"]]["ips"])
    n, R, s = len(keys), 33, ""
    for i, k in enumerate(keys):
        a = 2 * math.pi * i / n
        m = r["metrics"][k].get("pct")
        L = 9 + (R - 9) * m / 100 if num(m) else 14
        w = L * math.tan(math.pi / n) * .82
        fill = f'fill="{IPS}" fill-opacity="{.45 + .55 * m / 100:.2f}"' if num(m) else 'fill="none" stroke="#888" stroke-dasharray="2 2"'
        s += (f'<path transform="rotate({a * 180 / math.pi:.1f} 50 50)" d="M50 50C{50 - w} {50 - L * .45} {50 - w * .75} {50 - L * .85} 50 {50 - L}'
              f'C{50 + w * .75} {50 - L * .85} {50 + w} {50 - L * .45} 50 50Z" {fill}><title>{html.escape(METRICS[k]["label"])}: '
              f'{mval(k, r["metrics"][k]["v"])}</title></path>')

    def ring(items, rad, col):
        nonlocal s
        for i, p in enumerate(items):
            g = .09
            a0, a1 = 2 * math.pi * i / len(items) + g, 2 * math.pi * (i + 1) / len(items) - g
            s += f'<path d="{_arc(50, 50, rad, a0, a1)}" fill="none" stroke="{col}" stroke-opacity=".22" stroke-width="4.5"/>'
            if num(p):
                s += f'<path d="{_arc(50, 50, rad, a0, a0 + (a1 - a0) * max(.03, p / 100))}" fill="none" stroke="{col}" stroke-width="4.5"/>'
    ring([r["shares"][k].get("pct") for k in POS[r["pos"]]["tcs"]], 38.5, TCS)
    ring([r["parts"][k]["pct"] for k in ("participation", "gap", "standout")], 45, RIS)
    s += '<circle cx="50" cy="50" r="3.4" fill="#5A6684"/>'
    return svg_img(f'<svg xmlns="http://www.w3.org/2000/svg" width="{size}" height="{size}" viewBox="0 0 100 100">{s}</svg>', size)


def pitch(L, leaders, selected=None):
    """Six positional leaders on a pitch, with portraits. Positions are illustrative, not a formation."""
    lines = ('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 105 68" preserveAspectRatio="none" fill="none" stroke="rgba(128,128,128,.55)" stroke-width=".35">'
             '<rect x="1" y="1" width="103" height="66"/><path d="M52.5 1V67"/><circle cx="52.5" cy="34" r="9.15"/>'
             '<rect x="1" y="13.85" width="16.5" height="40.3"/><rect x="87.5" y="13.85" width="16.5" height="40.3"/></svg>')
    lines = svg_img(lines, "100%", "100%", "position:absolute;inset:0;width:100%;height:100%")
    nodes = ""
    for k in POS_KEYS:
        r = leaders.get(k)
        if not r:
            continue
        x, y = POS[k]["xy"]
        ring = "box-shadow:0 0 0 4px " + ACCENT + ";border-radius:50%" if selected == r["id"] else ""
        nodes += (f'<div class="tc-node" style="left:{x}%;top:{y}%"><span style="position:relative;display:inline-block;{ring}">'
                  f'{avatar_html(r["p"], r["t"], 76)}<span class="sc">{fmt(r["cpis"])}</span></span>'
                  f'<b>{html.escape(r["p"]["name"])}</b><span class="s">{html.escape(r["t"]["name"])}<br>{POS[k]["one"]}</span></div>')
    return f'<div class="tc-pitch">{lines}{nodes}</div>'


def who(r, size=40, sub=None):
    return (f'<div class="tc-row">{avatar_html(r["p"], r["t"], size)}<div><b>{html.escape(r["p"]["name"])}</b>'
            f'<div class="tc-small">{html.escape(sub or r["t"]["name"])}</div></div></div>')


def crest(t, size=26):
    return crest_html(t, size)


def pos_picker(key, default="FW", include_all=False, label="Role"):
    opts = (["ALL"] if include_all else []) + POS_KEYS
    names = {"ALL": "All roles", **{k: POS[k]["name"] for k in POS_KEYS}}
    if key in st.session_state:   # set elsewhere (e.g. another page): let the stored value win, no default
        v = st.segmented_control(label, opts, format_func=lambda k: names[k], key=key, required=True)
    else:
        v = st.segmented_control(label, opts, format_func=lambda k: names[k], default=default or "ALL", key=key, required=True)
    return "" if v == "ALL" else v


def share_pct(v):
    return pc(v)


__all__ = ["BRAND", "PROCESSES"]
