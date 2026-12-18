import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, text
from sqlalchemy.exc import TimeoutError as PoolTimeout

from main import app
from tacticly_api import api, store
from tacticly_api.config import get_settings, with_driver
from tacticly_api.db import admin_engine

from .test_store import same

VERCEL_LIMIT = 4_500_000


@pytest.fixture(scope="module")
def client():
    from .conftest import DEMO

    with admin_engine().begin() as c:
        store.replace_dataset(c, DEMO)
    yield TestClient(app, raise_server_exceptions=False)
    with admin_engine().begin() as c:
        c.execute(text("DELETE FROM datasets"))


def test_dataset_equals_the_source_file(client, demo):
    r = client.get("/api/dataset")
    assert r.status_code == 200
    assert same(r.json(), demo)
    assert len(r.content) < VERCEL_LIMIT


def test_caching_and_access_from_other_sites(client):
    r = client.get("/api/dataset")
    assert "s-maxage" in r.headers["cache-control"]
    # Sent even without an Origin header, because the CDN stores this answer for browsers.
    assert r.headers["access-control-allow-origin"] == "*"
    again = client.get("/api/dataset", headers={"If-None-Match": r.headers["etag"]})
    assert again.status_code == 304 and not again.content
    assert client.get("/api/health").headers["cache-control"] == "no-store"
    assert client.get("/api/players/nobody").headers["cache-control"] == "no-store"


def test_health(client):
    body = client.get("/api/health").json()
    assert body["status"] == "ok" and body["dataset"]["checksum"]


def test_teams(client, demo):
    assert same(client.get("/api/teams").json(), demo["teams"])


def test_player_filters(client, demo):
    get = lambda **q: client.get("/api/players", params=q).json()  # noqa: E731
    assert len(get()) == 648 and "bootstrap" not in get()[0]
    assert {p["teamId"] for p in get(club="ZAM")} == {"ZAM"}
    assert [p["id"] for p in get(club="ZAM", position="GK")] == [
        p["id"] for p in demo["players"] if p["teamId"] == "ZAM" and p["position"] == "GK"
    ]
    assert [p["name"] for p in get(name="nasser maher")] == ["Nasser Maher"]
    assert get(name="%") == [] and get(club="' OR 1=1 --") == []
    assert client.get("/api/players", params={"position": "XX"}).status_code == 422


def test_one_player(client, demo):
    p = demo["players"][0]
    assert same(client.get(f"/api/players/{p['id']}").json(), p)
    assert client.get("/api/players/nobody").status_code == 404


def test_read_only(client):
    for path in ("/api/dataset", "/api/players", "/api/teams"):
        assert client.post(path, json={}).status_code == 405


def test_no_dataset_yet(client):
    with admin_engine().connect() as c:
        t = c.begin()
        c.execute(text("DELETE FROM datasets"))
        app.dependency_overrides[api.snapshot] = lambda: c
        try:
            r = client.get("/api/dataset")
            assert r.status_code == 503 and r.headers["cache-control"] == "no-store"
            assert client.get("/api/health").json() == {"status": "ok", "dataset": None}
        finally:
            app.dependency_overrides.clear()
            t.rollback()


def test_database_down_says_so_without_details(client, monkeypatch):
    dead = create_engine("postgresql+psycopg://user:secret@127.0.0.1:1/none", connect_args={"connect_timeout": 1})
    monkeypatch.setattr(api, "api_engine", lambda: dead)
    r = client.get("/api/dataset")
    assert r.status_code == 503 and r.json() == {"detail": "The database is not available"}
    assert r.headers["cache-control"] == "no-store" and r.headers["access-control-allow-origin"] == "*"


def test_every_failure_has_the_same_headers(client, monkeypatch):
    def broken(error):
        def engine():
            raise error

        monkeypatch.setattr(api, "api_engine", engine)
        return client.get("/api/dataset")

    for error, status in ((PoolTimeout("busy"), 503), (RuntimeError("secret"), 500)):
        r = broken(error)
        assert r.status_code == status and "secret" not in r.text
        assert r.headers["cache-control"] == "no-store" and r.headers["access-control-allow-origin"] == "*"


def test_null_characters(client):
    assert client.get("/api/players/%00").status_code == 404
    assert client.get("/api/players?name=%00").status_code == 422


def test_a_missing_address_is_named_without_repeating_values(monkeypatch, tmp_path):
    monkeypatch.chdir(tmp_path)  # no .env file here
    monkeypatch.delenv("DATABASE_URL")
    monkeypatch.setenv("DATABASE_URL_UNPOOLED", "postgresql://u:secret@h/d")
    with pytest.raises(RuntimeError) as error:
        get_settings.__wrapped__()
    assert "DATABASE_URL is not set" in str(error.value) and "secret" not in str(error.value)


def test_addresses_use_the_installed_driver():
    for prefix in ("postgres://", "postgresql://", "postgresql+psycopg://"):
        assert with_driver(prefix + "u:p@h/d?sslmode=require") == "postgresql+psycopg://u:p@h/d?sslmode=require"
