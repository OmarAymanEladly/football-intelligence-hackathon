"""Player portraits and club badges.

Order of preference: a path or data URI in the data (player.photo, team.logo) -> licensed portrait in
data/demo/photos.json (matched on name + club) -> initials in club colours / drawn club badge.
The fallback is always available, so a missing image never leaves a hole.
"""
from __future__ import annotations

import base64
import html
import json
import re
import unicodedata
from functools import lru_cache

from .data import PHOTOS


def norm(s):
    s = unicodedata.normalize("NFD", str(s or ""))
    s = "".join(c for c in s if unicodedata.category(c) != "Mn").lower()
    s = re.sub(r"\b(sc|fc)\b", "", s)
    s = re.sub(r"\b(el|al)[\s-]+", "el", s)
    return re.sub(r"[^a-z0-9]", "", s)


@lru_cache(maxsize=1)
def photo_index():
    """{'name|club': {d, by, lic, licUrl, src}} with normalised keys, plus the raw credits."""
    if not PHOTOS.exists():
        return {}, {}
    raw = json.loads(PHOTOS.read_text(encoding="utf-8"))
    idx = {}
    for k, v in raw.items():
        club, name = k.split("|", 1)
        idx[norm(name) + "|" + norm(club)] = v
    return idx, raw


def photo_of(p, t):
    if p.get("photo"):
        return p["photo"]
    x = photo_index()[0].get(norm(p["name"]) + "|" + norm(t["name"]))
    return "data:image/jpeg;base64," + x["d"] if x else None


def initials(name):
    parts = [w for w in re.split(r"\s+", name.strip()) if w]
    if len(parts) == 1:
        return parts[0][:2].upper()
    return (parts[0][0] + parts[-1][0]).upper()


def _lum(hexc):
    h = hexc.lstrip("#")
    if len(h) != 6:
        return .5
    r, g, b = (int(h[i:i + 2], 16) / 255 for i in (0, 2, 4))
    f = (lambda c: c / 12.92 if c <= .03928 else ((c + .055) / 1.055) ** 2.4)
    return .2126 * f(r) + .7152 * f(g) + .0722 * f(b)


def on_colour(hexc):
    return "#111A33" if _lum(hexc) > .4 else "#FFFFFF"


def crest_svg(t, size=26):
    """Drawn shield in club colours with a three-letter code. Real logos only through team.logo, with permission."""
    a, b = (t.get("colors") or ["#97A2C4", "#142044"])[:2]
    code = html.escape((t.get("code") or t["id"])[:3].upper())
    txt = on_colour(a) if abs(_lum(a) - _lum(b)) < .08 else b
    return (f'<svg xmlns="http://www.w3.org/2000/svg" width="{size}" height="{size}" viewBox="0 0 40 40">'
            f'<path fill="{a}" stroke="#101A33A6" stroke-width="1.5" d="M20 1.5 36.5 6v15.5c0 8.5-7 14-16.5 17.5C10.5 35.5 3.5 30 3.5 21.5V6Z"/>'
            f'<path d="M3.5 27.5h33c-2.3 5.3-8.5 8.8-16.5 11.5-8-2.7-14.2-6.2-16.5-11.5Z" fill="{b}"/>'
            f'<text x="20" y="{22 if len(code) > 2 else 23}" text-anchor="middle" font-family="Arial,sans-serif" font-weight="700" font-size="{13 if len(code) > 2 else 16}" fill="{txt}">{code}</text></svg>')


def svg_img(svg, w, h=None, style=""):
    """Inline SVG as an <img>. st.html sanitises markup and removes <svg>, but keeps images with data URIs."""
    uri = "data:image/svg+xml;base64," + base64.b64encode(svg.encode()).decode()
    return f'<img src="{uri}" width="{w}" height="{h or w}" alt="" style="display:inline-block;vertical-align:middle;{style}">'


def crest_html(t, size=26):
    if t.get("logo"):
        return f'<img src="{html.escape(t["logo"])}" width="{size}" height="{size}" alt="" style="vertical-align:middle;object-fit:contain">'
    return svg_img(crest_svg(t, size), size)


def crest_uri(t):
    if t.get("logo"):
        return t["logo"]
    return "data:image/svg+xml;base64," + base64.b64encode(crest_svg(t, 40).encode()).decode()


def initials_svg(p, t, size=64):
    a = (t.get("colors") or ["#33415F"])[0]
    return (f'<svg xmlns="http://www.w3.org/2000/svg" width="{size}" height="{size}" viewBox="0 0 64 64">'
            f'<circle cx="32" cy="32" r="32" fill="{a}"/><text x="32" y="40" text-anchor="middle" font-family="Arial,sans-serif" '
            f'font-weight="700" font-size="23" fill="{on_colour(a)}">{html.escape(initials(p["name"]))}</text></svg>')


def avatar_uri(p, t):
    """Image for tables and st.image: the photo, or initials in club colours."""
    return photo_of(p, t) or "data:image/svg+xml;base64," + base64.b64encode(initials_svg(p, t).encode()).decode()


def avatar_html(p, t, size=64, badge=True):
    """Circular portrait with the club badge in the corner. Falls back to initials if the image fails to load."""
    u = photo_of(p, t)
    a = (t.get("colors") or ["#33415F"])[0]
    ini_ = html.escape(initials(p["name"]))
    img = (f'<img src="{html.escape(u)}" alt="" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover" '
           f'onerror="this.remove()">') if u else ""
    bd = (f'<span style="position:absolute;right:-4%;bottom:-4%;line-height:0">{crest_html(t, max(16, round(size * .36)))}</span>') if badge else ""
    return (f'<span class="tc-av" style="width:{size}px;height:{size}px"><span class="tc-ph" style="background:{a};color:{on_colour(a)};'
            f'font-size:{round(size * .36)}px">{ini_}{img}</span>{bd}</span>')


def credits():
    return photo_index()[1]
