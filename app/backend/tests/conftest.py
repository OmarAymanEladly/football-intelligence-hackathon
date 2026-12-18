"""The tests use a real Postgres, in a database of their own that is created and dropped here.

Start one with `docker compose up -d db` in app/, or set TEST_DATABASE_URL to another server.
"""

import copy
import json
import os
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config
from sqlalchemy import NullPool, create_engine, text
from sqlalchemy.engine import make_url

ROOT = Path(__file__).parents[1]
SERVER = make_url(os.environ.get("TEST_DATABASE_URL", "postgresql+psycopg://tacticly:tacticly@127.0.0.1:5433/tacticly"))
TEST_URL = SERVER.set(database="tacticly_test")
os.environ["DATABASE_URL"] = TEST_URL.render_as_string(hide_password=False).replace("postgresql+psycopg", "postgresql")
# Set, not removed: a .env file may hold the live address, and the environment wins over the file.
os.environ["DATABASE_URL_UNPOOLED"] = os.environ["DATABASE_URL"]

DEMO_FILE = ROOT / "data" / "demo-dataset.json"
DEMO = json.loads(DEMO_FILE.read_text(encoding="utf-8"))


@pytest.fixture(scope="session", autouse=True)
def database():
    from tacticly_api.db import admin_engine, api_engine

    for engine in (admin_engine(), api_engine()):
        assert engine.url.database == "tacticly_test", "The tests delete data and must only use their own database"
    server = create_engine(SERVER, isolation_level="AUTOCOMMIT", poolclass=NullPool)
    with server.connect() as c:
        c.execute(text("DROP DATABASE IF EXISTS tacticly_test WITH (FORCE)"))
        c.execute(text("CREATE DATABASE tacticly_test"))
    command.upgrade(Config(ROOT / "alembic.ini"), "head")
    yield
    api_engine().dispose()
    with server.connect() as c:
        c.execute(text("DROP DATABASE tacticly_test WITH (FORCE)"))


@pytest.fixture
def connection():
    """Changes made through this connection are undone after the test."""
    from tacticly_api.db import admin_engine

    with admin_engine().connect() as c:
        transaction = c.begin()
        yield c
        transaction.rollback()


@pytest.fixture
def demo():
    return copy.deepcopy(DEMO)


@pytest.fixture
def small():
    """The smallest valid dataset, with every kind of gap: missing, null, zero, empty and unknown fields."""
    return {
        "meta": {"source": "test", "label": "Small", "season": None},
        "teams": [
            {"id": "B", "name": "Second", "possession": None, "points": 0, "totals": {"goals": 0, "xg": None}},
            {"id": "A", "name": "First", "colors": ["#FFFFFF"], "possession": 51.5, "matches": 2.5},
        ],
        "players": [
            {"id": "2", "name": "Null", "teamId": "A", "position": None, "minutes": None, "stats": {"goals": None}},
            {"id": "1", "name": "Missing", "teamId": "B"},
            {"id": "3", "name": "Zero", "teamId": "A", "position": "GK", "minutes": 0, "stats": {}, "participation": None},
            {"id": "4", "name": "Odd 100%_'", "teamId": "A", "position": "GK", "minutes": "90", "unknown": {"x": [1, None]}},
        ],
        "matches": [{"id": "m", "home": "A", "away": "B", "hg": 0, "ag": None, "hxg": 0.1}, {"home": "B", "away": "A"}],
        "playerMatches": {"2": [[1, 90, None, 0, 0], [0, 45.5, 12, 1, 0]], "3": []},
        "shots": [["2", 1, 10, None, None, 0.3, 2], ["1", 0, 5, 90.25, 30, 0.05, 0]],
        "validation": {},
        "later": [1, {"a": None}],
    }
