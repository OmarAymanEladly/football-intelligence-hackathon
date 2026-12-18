"""The Python engine must give the same numbers as the original JavaScript prototype.

tests/fixtures/js_scores.json was produced by the JavaScript engine on the demo dataset, for tiers A, B and C,
with the default model and with a custom one (other weights, shrinkage, absolute-minutes eligibility, xG removed).
"""
import json
import math
from pathlib import Path

import pytest

from tacticly.data import DEMO, for_tier, normalise
from tacticly.engine import DEFAULT_CFG, POS_KEYS, WEIGHT_GRID, score_league, stability

FIX = json.loads((Path(__file__).parent / "fixtures" / "js_scores.json").read_text(encoding="utf-8"))
CFGS = {"default": DEFAULT_CFG,
        "custom": {**DEFAULT_CFG, "w": {"ips": 55, "tcs": 15, "ris": 30}, "k": 120, "shareWeight": 35,
                   "elig": {"mode": "minutes", "value": 700}, "drop": "xg"}}
FIELDS = ["ips", "tcs", "ris", "cpis", "trad", "gap", "standout", "rank", "rankTrad", "rankIps", "rankTcs", "rankRis",
          "ipsPct", "risPct", "gain", "eligible", "coverage"]
DS = normalise(json.loads(DEMO.read_text(encoding="utf-8")))["ds"]


def same(a, b):
    if a is None or b is None:
        return a is None and b is None
    if isinstance(a, bool) or isinstance(b, bool):
        return a == b
    return math.isclose(a, b, rel_tol=1e-9, abs_tol=1e-9)


@pytest.mark.parametrize("key", list(FIX))
def test_matches_javascript(key):
    tier, name = key.split("-")
    R = score_league(for_tier(DS, tier), CFGS[name])
    exp = FIX[key]
    assert set(R["byId"]) == set(exp["players"])
    bad = [(pid, f, R["byId"][pid].get(f), v) for pid, row in exp["players"].items() for f, v in row.items()
           if not same(R["byId"][pid].get(f), v)]
    assert not bad, bad[:5]
    assert {k: (R["leaders"][k] or {}).get("id") for k in POS_KEYS} == exp["leaders"]
    st = stability(R["ranks"]["FW"])
    assert all(same(st[i][k], v) for i, o in exp["stab"].items() for k, v in o.items())


def test_weight_grid():
    assert len(WEIGHT_GRID) == 36 and all(w["ips"] + w["tcs"] + w["ris"] == 100 and min(w.values()) >= 10 for w in WEIGHT_GRID)


def test_no_negative_raw_values_in_demo():
    assert all(v >= 0 for p in DS["players"] for v in p["stats"].values() if isinstance(v, (int, float)))


def test_impossible_values_become_missing():
    raw = json.loads(DEMO.read_text(encoding="utf-8"))
    p = raw["players"][0]
    p["stats"]["xg"], p["stats"]["sot"], p["stats"]["shots"] = -1.5, 30, 10
    r = normalise(raw)
    q = next(x for x in r["ds"]["players"] if x["id"] == p["id"])
    assert q["stats"]["xg"] is None and q["stats"]["sot"] is None and len(r["impossible"]) == 2
