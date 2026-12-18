import copy
import json
from concurrent.futures import ThreadPoolExecutor

import pytest
from alembic import command
from alembic.config import Config
from sqlalchemy import func, select, text

from tacticly_api import import_dataset, store
from tacticly_api.db import admin_engine
from tacticly_api.models import Base, Dataset, Player
from tacticly_api.validate import InvalidDataset, check, parse

from .conftest import DEMO_FILE, ROOT


def same(a, b):
    """Equal values and equal gaps: {"x": None} is not {}, and true is not 1."""
    if isinstance(a, dict) and isinstance(b, dict):
        return a.keys() == b.keys() and all(same(a[k], b[k]) for k in a)
    if isinstance(a, list) and isinstance(b, list):
        return len(a) == len(b) and all(map(same, a, b))
    return isinstance(a, bool) == isinstance(b, bool) and a == b


def round_trip(connection, raw):
    store.replace_dataset(connection, raw)
    return json.loads(json.dumps(store.read_dataset(connection, store.current(connection))))


def counts(connection):
    return {t.name: connection.scalar(select(func.count()).select_from(t)) for t in Base.metadata.sorted_tables}


def test_demo_comes_back_exactly(connection, demo):
    assert same(round_trip(connection, demo), demo)


def test_gaps_come_back_exactly(connection, small):
    assert same(round_trip(connection, small), small)


@pytest.mark.parametrize("change", [{"matches": None, "playerMatches": None, "shots": None}, {"shots": [], "playerMatches": {}}])
def test_lists_that_are_null_or_empty(connection, small, change):
    raw = {**small, "playerMatches": {}, "shots": [], **change}
    assert same(round_trip(connection, raw), raw)


def test_only_the_required_lists(connection, small):
    raw = {"teams": small["teams"], "players": small["players"]}
    assert same(round_trip(connection, raw), raw)


def test_loading_twice_leaves_one_copy(connection, demo):
    store.replace_dataset(connection, demo)
    first = counts(connection)
    store.replace_dataset(connection, demo)
    assert counts(connection) == first
    assert first["datasets"] == 1 and first["teams"] == 21 and first["players"] == 648


def test_migration_matches_the_models():
    command.check(Config(ROOT / "alembic.ini"))


BROKEN = {
    "no teams": lambda d: d.update(teams=[]),
    "players missing": lambda d: d.pop("players"),
    "duplicate player": lambda d: d["players"].append(copy.deepcopy(d["players"][0])),
    "duplicate team": lambda d: d["teams"].append(copy.deepcopy(d["teams"][0])),
    "unknown club": lambda d: d["players"][0].update(teamId="nobody"),
    "number as id": lambda d: d["players"][0].update(id=7),
    "player without a name": lambda d: d["players"][0].pop("name"),
    "player is text": lambda d: d["players"].append("x"),
    "match with an unknown club": lambda d: d["matches"][0].update(home="X"),
    "match record past the end": lambda d: d["playerMatches"]["2"][0].__setitem__(0, 99),
    "match record before the start": lambda d: d["playerMatches"]["2"][0].__setitem__(0, -1),
    "match record too short": lambda d: d["playerMatches"]["2"][0].pop(),
    "match record of an unknown player": lambda d: d["playerMatches"].update(x=[]),
    "shot of an unknown player": lambda d: d["shots"][0].__setitem__(0, "x"),
    "shot with text": lambda d: d["shots"][0].__setitem__(3, "far"),
    "meta is a list": lambda d: d.update(meta=[]),
    "notice is a number": lambda d: d["meta"].update(notice=5),
    "stats is text": lambda d: d["players"][0].update(stats="x"),
    "totals is a number": lambda d: d["teams"][0].update(totals=5),
    "colour is a number": lambda d: d["teams"][0].update(colors=[1]),
    "round is text": lambda d: d["matches"][0].update(md="one"),
    "draws without scores": lambda d: d["players"][0].update(bootstrap={"segment": {"a": 1}}),
    "draws of different lengths": lambda d: d["players"][0].update(
        bootstrap={"match": {"ips": [1], "tcs": [1, 2], "ris": [1]}}
    ),
}


@pytest.mark.parametrize("name", BROKEN)
def test_broken_data_is_refused(small, name):
    check(small)
    BROKEN[name](small)
    with pytest.raises(InvalidDataset):
        check(small)


@pytest.mark.parametrize("body", ["", "{", "[]", "null", '{"teams": NaN}', '{"a": 1e999}', '{"a": "\\u0000"}', '{"a": "\\ud800"}', '{"a": 99999999999999999999}'])
def test_text_that_is_not_a_dataset(body):
    with pytest.raises(InvalidDataset):
        check(parse(body))


@pytest.fixture
def clean():
    def empty():
        with admin_engine().begin() as c:
            c.execute(text("DELETE FROM datasets"))

    empty()
    yield
    empty()


def test_command_loads_and_a_bad_file_changes_nothing(clean, tmp_path, small, capsys):
    assert import_dataset.main([str(DEMO_FILE)]) == 0
    with admin_engine().connect() as c:
        before = (counts(c), c.scalar(select(Dataset.id)))
    small["players"][0]["teamId"] = "nobody"
    bad = tmp_path / "bad.json"
    bad.write_text(json.dumps(small), encoding="utf-8")
    assert import_dataset.main([str(bad)]) == 1
    assert "unknown teamId nobody" in capsys.readouterr().err
    assert import_dataset.main([str(tmp_path / "missing.json")]) == 1
    assert import_dataset.main([str(bad), "--if-empty"]) == 0
    with admin_engine().connect() as c:
        assert (counts(c), c.scalar(select(Dataset.id))) == before


def test_if_empty_waits_for_a_load_that_is_still_running(clean, small, tmp_path):
    file = tmp_path / "small.json"
    file.write_text(json.dumps(small), encoding="utf-8")
    with ThreadPoolExecutor(1) as pool:
        with admin_engine().begin() as c:
            store.replace_dataset(c, {**small, "meta": {"label": "First"}})
            second = pool.submit(import_dataset.main, [str(file), "--if-empty"])
            with pytest.raises(TimeoutError):
                second.result(timeout=0.7)
        assert second.result(timeout=10) == 0
    with admin_engine().connect() as c:
        assert store.read_dataset(c, store.current(c))["meta"]["label"] == "First"


def test_a_failure_while_writing_changes_nothing(clean, small, monkeypatch):
    with admin_engine().begin() as c:
        store.replace_dataset(c, small)
    real = store._insert

    def fail(connection, table, rows):
        if table is not Player:
            return real(connection, table, rows)
        raise RuntimeError("connection lost")

    monkeypatch.setattr(store, "_insert", fail)
    with pytest.raises(RuntimeError), admin_engine().begin() as c:
        store.replace_dataset(c, {**small, "meta": {"label": "New"}})
    with admin_engine().connect() as c:
        assert store.read_dataset(c, store.current(c))["meta"]["label"] == "Small"
