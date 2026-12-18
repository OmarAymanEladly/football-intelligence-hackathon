"""Read-only API. Data is loaded with the import command, never over the web, because there is no login."""

import logging
from collections.abc import Awaitable, Callable, Iterator
from typing import Annotated, Any, Literal

from fastapi import Depends, FastAPI, HTTPException, Query, Request
from fastapi.responses import JSONResponse, Response
from sqlalchemy import Connection, RowMapping
from sqlalchemy.exc import DBAPIError, OperationalError
from sqlalchemy.exc import TimeoutError as PoolTimeout

from . import store
from .db import api_engine

log = logging.getLogger("tacticly")

# The CDN keeps an answer for five minutes, then serves it once more while it fetches a new one.
CACHE = {"Cache-Control": "public, max-age=0, s-maxage=300, stale-while-revalidate=600"}
NO_NULL = r"^[^\x00]*$"  # Postgres text cannot hold a null character

app = FastAPI(title="Tacticly API", version="1.0.0", docs_url="/api/docs", openapi_url="/api/openapi.json", redoc_url=None)


@app.middleware("http")
async def common_headers(request: Request, call_next: Callable[[Request], Awaitable[Response]]) -> Response:
    """Public, read-only data, so any site may read it. Sent on every answer, even without an Origin header: the CDN may
    store that answer and hand it to a browser later."""
    try:
        response = await call_next(request)
    except Exception:
        log.exception("Request failed")
        response = JSONResponse({"detail": "Something went wrong on the server"}, 500)
    response.headers["Access-Control-Allow-Origin"] = "*"
    response.headers.setdefault("Cache-Control", "no-store")
    return response


@app.exception_handler(DBAPIError)
def database_unavailable(_: Request, error: DBAPIError) -> JSONResponse:
    log.error("Database error: %s", type(error.orig).__name__ if error.orig else type(error).__name__)
    down = isinstance(error, OperationalError)
    return JSONResponse({"detail": "The database is not available" if down else "The database could not answer"}, 503)


@app.exception_handler(PoolTimeout)
def too_busy(_: Request, __: PoolTimeout) -> JSONResponse:
    return JSONResponse({"detail": "The database is busy, try again"}, 503)


def snapshot() -> Iterator[Connection]:
    with api_engine().connect().execution_options(isolation_level="REPEATABLE READ") as connection:
        yield connection


Db = Annotated[Connection, Depends(snapshot)]


def loaded(db: Db) -> RowMapping:
    dataset = store.current(db)
    if dataset is None:
        raise HTTPException(503, "No dataset has been loaded yet")
    return dataset


Loaded = Annotated[RowMapping, Depends(loaded)]


def answer(body: Any) -> JSONResponse:
    """Sent as it is. A response model would fill in or drop the fields that are missing on purpose."""
    return JSONResponse(body, headers=CACHE)


@app.get("/api/health")
def health(db: Db) -> dict[str, Any]:
    dataset = store.current(db)
    return {"status": "ok", "dataset": dataset and {"loadedAt": dataset["loaded_at"], "checksum": dataset["checksum"]}}


@app.get("/api/dataset")
def dataset(db: Db, current: Loaded, request: Request) -> Response:
    etag = f'W/"{current["checksum"][:32]}"'
    headers = {**CACHE, "ETag": etag}
    if etag in request.headers.get("if-none-match", ""):
        return Response(status_code=304, headers=headers)
    return JSONResponse(store.read_dataset(db, current), headers=headers)


@app.get("/api/teams")
def teams(db: Db, current: Loaded) -> Response:
    return answer(store.read_teams(db, current["id"]))


@app.get("/api/players")
def players(
    db: Db,
    current: Loaded,
    club: Annotated[str | None, Query(description="Club id, such as ZAM", max_length=40, pattern=NO_NULL)] = None,
    position: Literal["GK", "FB", "CB", "DM", "AM", "FW"] | None = None,
    name: Annotated[str | None, Query(description="Part of a name", max_length=80, pattern=NO_NULL)] = None,
) -> Response:
    return answer(store.find_players(db, current["id"], club, position, name))


@app.get("/api/players/{player_id}")
def player(db: Db, current: Loaded, player_id: str) -> Response:
    found = None if "\x00" in player_id else store.read_player(db, current["id"], player_id)
    if found is None:
        raise HTTPException(404, "No such player")
    return answer(found)
