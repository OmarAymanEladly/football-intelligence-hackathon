"""Data source and adapter.

DataSource: where the dataset comes from. The official file replaces the demo league everywhere:
  1. data/processed/tacticly-data.json   (written by the Python pipeline; git-ignored)
  2. data/demo/demo-dataset.json         (synthetic statistics, real identities)
A JSON file can also be uploaded on the Method page for a quick check.

Adapter: validates, normalises, and downgrades by data tier. If the processed file differs from the
contract in docs/DATA-CONTRACT.md, this is the only module to edit.
"""
from __future__ import annotations

import copy
import json
from pathlib import Path

from .engine import METRICS, POS, POS_KEYS, PROCESSES, RAW_PAIRS, metric_value, num

ROOT = Path(__file__).resolve().parent.parent
OFFICIAL = ROOT / "data" / "processed" / "tacticly-data.json"
DEMO = ROOT / "data" / "demo" / "demo-dataset.json"
PHOTOS = ROOT / "data" / "demo" / "photos.json"

POSITION_ALIASES = {"G": "GK", "GKP": "GK", "GOALKEEPER": "GK", "LB": "FB", "RB": "FB", "LWB": "FB", "RWB": "FB",
                    "WB": "FB", "FULLBACK": "FB", "DC": "CB", "LCB": "CB", "RCB": "CB", "CD": "CB", "CDM": "DM",
                    "DMC": "DM", "CM": "DM", "CAM": "AM", "AMC": "AM", "ST": "FW", "CF": "FW", "LW": "FW",
                    "RW": "FW", "SS": "FW"}
TIERS = {
    "A": dict(name="Rich", d="Event times and substitutions: genuine on-pitch comparison, match-resampling uncertainty"),
    "B": dict(name="Moderate", d="Player-match and team-match records: participation measured per match, resampling uncertainty"),
    "C": dict(name="Limited", d="Season totals only: shares, opportunity adjustment and replacement gap. No participation claims"),
}


def load_raw():
    """Return (raw dataset, path it came from)."""
    path = OFFICIAL if OFFICIAL.exists() else DEMO
    return json.loads(path.read_text(encoding="utf-8")), path


def normalise(raw):
    """Validate and clean a dataset. Returns dict(ds, errors, warnings, impossible, coverage)."""
    ds, errors, warnings = copy.deepcopy(raw), [], []
    ds["meta"] = {"source": "unknown", "label": "Unnamed dataset", **(ds.get("meta") or {})}
    if not isinstance(ds.get("teams"), list) or not ds["teams"]:
        errors.append("teams is missing or empty")
    if not isinstance(ds.get("players"), list) or not ds["players"]:
        errors.append("players is missing or empty")
    if errors:
        return dict(errors=errors, warnings=warnings)
    tid, pid = set(), set()
    for t in ds["teams"]:
        if not t.get("id") or not t.get("name"):
            errors.append("A team has no id or name")
        if t.get("id") in tid:
            errors.append(f"Duplicate team id {t.get('id')}")
        tid.add(t.get("id"))
        t.setdefault("totals", {})
        t.setdefault("colors", ["#97A2C4", "#142044"])
        if not num(t.get("minutesAvailable")):
            t["minutesAvailable"] = t["matches"] * 90 if num(t.get("matches")) else None
        if not num(t.get("possession")):
            warnings.append(f"{t.get('name')}: no possession, opportunity adjustment uses 50%")
    bad_pos = 0
    for p in ds["players"]:
        if not p.get("id") or not p.get("name"):
            errors.append("A player has no id or name")
        if p.get("id") in pid:
            errors.append(f"Duplicate player id {p.get('id')}")
        pid.add(p.get("id"))
        if p.get("teamId") not in tid:
            errors.append(f"{p.get('name') or p.get('id')}: unknown teamId {p.get('teamId')}")
        rawp = str(p.get("position") or "").upper()
        p["position"] = rawp if rawp in POS else POSITION_ALIASES.get(rawp)
        if not p["position"]:
            bad_pos += 1
        if p.get("stats") is None:
            p["stats"] = {}
        if not num(p.get("minutes")):
            p["minutes"] = 0
            warnings.append(f"{p.get('name')}: minutes missing, treated as not eligible")
    if bad_pos:
        warnings.append(f"{bad_pos} player(s) have no recognised position and are left out")

    # Impossible raw values are set to missing, never hidden with an absolute value.
    # Signed, derived metrics (xG Difference, goals prevented) are calculated here, not imported.
    impossible = []
    teams = {t["id"]: t for t in ds["teams"]}

    def bad(p, k, why):
        impossible.append(f"{p['name']}: {k} {why}")
        p["stats"][k] = None
    for p in ds["players"]:
        for k, v in list(p["stats"].items()):
            if v is not None and not num(v):
                bad(p, k, "is not a number")
            elif v is not None and v < 0:
                bad(p, k, f"is negative ({v})")
        for a, b in RAW_PAIRS:
            if num(p["stats"].get(a)) and num(p["stats"].get(b)) and p["stats"][a] > p["stats"][b]:
                bad(p, a, f"is larger than {b}")
        if p["minutes"] < 0:
            impossible.append(f"{p['name']}: negative minutes")
            p["minutes"] = 0
        t = teams.get(p.get("teamId"))
        if t and num(t.get("minutesAvailable")) and p["minutes"] > t["minutesAvailable"] * 1.1:
            warnings.append(f"{p['name']}: more minutes than the club played")
    for t in ds["teams"]:
        for k in ("xgFor", "xgAgainst", "gf", "ga"):
            if num(t.get(k)) and t[k] < 0:
                impossible.append(f"{t['name']}: {k} is negative")
                t[k] = None
        for k in list(t["totals"]):
            if num(t["totals"][k]) and t["totals"][k] < 0:
                impossible.append(f"{t['name']}: total {k} is negative")
                del t["totals"][k]
        if num(t.get("possession")) and not 0 < t["possession"] < 100:
            impossible.append(f"{t['name']}: possession outside 0 to 100")
            t["possession"] = None
    if impossible:
        warnings.insert(0, f"{len(impossible)} impossible value(s) treated as missing: " + "; ".join(impossible[:3]))

    # team totals can be derived if the pipeline did not send them
    fields = list(dict.fromkeys(f for P in PROCESSES.values() for f in P["f"]))
    for t in ds["teams"]:
        for f in fields:
            if f not in t["totals"]:
                v = [p["stats"][f] for p in ds["players"] if p["teamId"] == t["id"] and num(p["stats"].get(f))]
                t["totals"][f] = sum(v) if v else None

    def has(k):
        return any(num(((p.get("participation") or {}).get(k) or {}).get("adj")) for p in ds["players"])
    ds["maxTier"] = "A" if has("segment") else "B" if has("match") else "C"
    for k, d in (("matches", []), ("playerMatches", {}), ("shots", []), ("validation", {})):
        if ds.get(k) is None:
            ds[k] = d
    cov = {}
    for k in METRICS:
        pos = [p for p in POS_KEYS if k in POS[p]["ips"]]
        if not pos:
            continue
        a = [p for p in ds["players"] if p["position"] in pos and p["minutes"] >= 450]
        cov[k] = len([p for p in a if num(metric_value(p, k))]) / len(a) if a else 0
    # shots without usable coordinates may exist, but they can never switch the shot map on
    ds["shots"] = [s for s in ds["shots"] if isinstance(s, list) and len(s) >= 7 and num(s[3]) and num(s[4])
                   and 0 <= s[3] <= 105 and 0 <= s[4] <= 68 and num(s[5]) and 0 <= s[5] <= 1]
    return dict(ds=ds, errors=errors, warnings=warnings, impossible=impossible, coverage=cov)


def for_tier(ds, tier):
    """A view of the dataset containing only what the given tier would really have."""
    key = "segment" if tier == "A" else "match"
    players = []
    for p in ds["players"]:
        q = dict(p)
        q["participation"] = None if tier == "C" else ((p.get("participation") or {}).get(key))
        q["draws"] = None if tier == "C" else ((p.get("bootstrap") or {}).get(key))
        players.append(q)
    return {**ds, "shots": ds["shots"] if tier == "A" else [], "matches": [] if tier == "C" else ds["matches"],
            "playerMatches": {} if tier == "C" else ds["playerMatches"], "players": players}


def is_demo(ds):
    return ds["meta"].get("source") != "official"
