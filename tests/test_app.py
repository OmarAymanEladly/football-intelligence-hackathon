"""Smoke tests: every page renders without an exception, in the default and a changed state."""
import json
from pathlib import Path

import pytest
from streamlit.testing.v1 import AppTest

from tacticly import data as D
from tacticly.engine import DEFAULT_CFG, score_league
from tacticly.model import League

PAGES = ["final_six", "rankings", "discovery", "compare", "clubs", "lab", "method", "fan_zone"]


def run(page, setup=None, qp=None):
    at = AppTest.from_file("../app.py", default_timeout=180)
    if setup:
        setup(at)
    at.run()
    assert not at.exception, [e.message for e in at.exception]
    if qp:
        for k, v in qp.items():
            at.query_params[k] = v
    at.switch_page(f"views/{page}.py").run()
    assert not at.exception, [e.message for e in at.exception]
    return at


@pytest.mark.parametrize("page", PAGES)
def test_page_renders(page, tmp_path, monkeypatch):
    monkeypatch.setattr("tacticly.fanzone.STORE", tmp_path / "fan.json")
    at = run(page)
    assert any("DEMO MODE" in w.body for w in at.warning)


def _league():
    raw, _ = D.load_raw()
    ds = D.normalise(raw)["ds"]
    return League(ds, score_league(D.for_tier(ds, ds["maxTier"]), DEFAULT_CFG), ds["maxTier"], True)


def test_player_pages():
    L = _league()
    for pos in L.R["ranks"]:
        for r in L.cohort(pos)[:2] + L.cohort(pos)[-1:]:
            run("player", qp={"id": r["id"]})
    out = next(r for r in L.R["byId"].values() if not r["eligible"])
    run("player", qp={"id": out["id"]})
    run("player", qp={"id": "nobody"})


@pytest.mark.parametrize("game", ["daily", "guess", "higher-lower", "quiz", "predict", "xi"])
def test_games_render_and_play(game, tmp_path, monkeypatch):
    monkeypatch.setattr("tacticly.fanzone.STORE", tmp_path / "fan.json")
    at = run("fan_zone", qp={"game": game})
    btn = [b for b in at.button if b.label in ("This one", "Guess", "▲ Higher", "Pick")]
    if game == "quiz":
        btn = [b for b in at.button if b.key and b.key.startswith("q_0_")]
    if game != "xi":
        assert btn, "a fresh game should offer an answer"
    if btn:
        btn[0].click().run()
        assert not at.exception, [e.message for e in at.exception]
        saved = json.loads((tmp_path / "fan.json").read_text(encoding="utf-8"))
        assert saved["games"] or saved["daily"], "the action should be saved"
    assert not (Path("outputs") / "fanzone.json").exists(), "tests must not touch real progress"


def test_tier_c_and_custom_model():
    def setup(at):
        at.session_state["cfg"] = {**json.loads(json.dumps(DEFAULT_CFG)), "w": {"ips": 60, "tcs": 20, "ris": 20}}
        at.session_state["preset"] = "individual"
        at.session_state["tier"] = "C"
        at.session_state["cls"] = {"basis": "score", "ips": 60, "ris": 60, "gain": 1, "min": 40, "ev": 1}
        at.session_state["cmp"] = []
        at.session_state["upload"] = None
        at.session_state["version"] = 0
    for p in PAGES[:-1]:
        run(p, setup)


def test_classification_counts_match_web_prototype():
    L = _league()
    counts = {}
    for k in L.R["ranks"]:
        for r in L.cohort(k):
            c = L.classify(r)["id"]
            counts[c] = counts.get(c, 0) + 1
    assert counts == {"essential": 19, "gem": 7, "known": 6, "strong": 12, "lower": 66, "insufficient": 10}
