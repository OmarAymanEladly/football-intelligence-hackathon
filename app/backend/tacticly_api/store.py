"""Writing and reading the dataset. There is always at most one, and it is replaced in a single transaction."""

import hashlib
import json
from collections.abc import Iterator
from itertools import batched
from typing import Any

from sqlalchemy import Connection, RowMapping, Select, delete, insert, select, text

from .models import Base, Dataset, Match, Player, PlayerMatch, Shot, Team
from .records import MATCH, PLAYER, PLAYER_MATCH, SHOT, TEAM, Record, from_row, tidy, to_row
from .validate import check

LOAD_LOCK = 7_265_101


def lock(connection: Connection) -> None:
    """Held until the transaction ends. Loads wait for each other, and readers are not affected."""
    connection.execute(text("SELECT pg_advisory_xact_lock(:k)"), {"k": LOAD_LOCK})


def replace_dataset(connection: Connection, raw: Record) -> int:
    """Validates, then swaps the dataset. The caller owns the transaction, so a failure leaves the old data in place."""
    check(raw)
    lock(connection)
    connection.execute(delete(Dataset))
    checksum = hashlib.sha256(json.dumps(raw, sort_keys=True, ensure_ascii=False).encode()).hexdigest()
    # Tables hold the lists. Everything else, and a list that was absent or null, is kept as it was.
    matches, shots, player_matches = raw.get("matches"), raw.get("shots"), raw.get("playerMatches")
    extra = {k: v for k, v in raw.items() if k not in ("teams", "players", "matches", "shots", "playerMatches")}
    extra |= {k: raw[k] for k in ("matches", "shots", "playerMatches") if k in raw and raw[k] is None}
    present = [k for k in ("matches", "shots", "playerMatches") if raw.get(k) is not None]
    # A player may be listed with no match records at all, which leaves no rows behind.
    empty = [player for player, lines in (player_matches or {}).items() if not lines]
    dataset_id = connection.execute(
        insert(Dataset).returning(Dataset.id),
        {"checksum": checksum, "extra": {"fields": extra, "present": present, "withoutMatches": empty}},
    ).scalar_one()

    def rows(records: list[Record], fields: Any) -> Iterator[Record]:
        for i, record in enumerate(records):
            yield {"dataset_id": dataset_id, "position": i, **to_row(record, fields)}

    _insert(connection, Team, rows(raw["teams"], TEAM))
    _insert(connection, Player, rows(raw["players"], PLAYER))
    _insert(connection, Match, rows(matches or [], MATCH))
    _insert(
        connection,
        PlayerMatch,
        (
            {"dataset_id": dataset_id, "player_id": player, "position": i, **dict(zip(PLAYER_MATCH, values, strict=True))}
            for player, lines in (player_matches or {}).items()
            for i, values in enumerate(lines)
        ),
    )
    _insert(
        connection,
        Shot,
        ({"dataset_id": dataset_id, "position": i, **dict(zip(SHOT, s, strict=True))} for i, s in enumerate(shots or [])),
    )
    return dataset_id


def _insert(connection: Connection, table: type[Base], rows: Iterator[Record]) -> None:
    for chunk in batched(rows, 500):
        connection.execute(insert(table), list(chunk))


def current(connection: Connection) -> RowMapping | None:
    return connection.execute(select(Dataset.__table__).order_by(Dataset.id.desc()).limit(1)).mappings().first()


def _rows(connection: Connection, statement: Select[Any]) -> Iterator[RowMapping]:
    return iter(connection.execute(statement).mappings())


def read_dataset(connection: Connection, dataset: RowMapping) -> Record:
    """Use one REPEATABLE READ transaction, so a load that finishes halfway cannot mix two datasets."""
    n, stored = dataset["id"], dataset["extra"]
    out: Record = dict(stored["fields"])
    out["teams"] = read_teams(connection, n)
    out["players"] = [
        from_row(r, PLAYER)
        for r in _rows(connection, select(Player.__table__).where(Player.dataset_id == n).order_by(Player.position))
    ]
    if "matches" in stored["present"]:
        statement = select(Match.__table__).where(Match.dataset_id == n).order_by(Match.position)
        out["matches"] = [from_row(r, MATCH) for r in _rows(connection, statement)]
    if "playerMatches" in stored["present"]:
        lines: dict[str, list[Any]] = {player: [] for player in stored["withoutMatches"]}
        statement = (
            select(PlayerMatch.__table__)
            .where(PlayerMatch.dataset_id == n)
            .order_by(PlayerMatch.player_id, PlayerMatch.position)
        )
        for r in _rows(connection, statement):
            lines.setdefault(r["player_id"], []).append([tidy(r[c]) for c in PLAYER_MATCH])
        out["playerMatches"] = lines
    if "shots" in stored["present"]:
        statement = select(Shot.__table__).where(Shot.dataset_id == n).order_by(Shot.position)
        out["shots"] = [[tidy(r[c]) for c in SHOT] for r in _rows(connection, statement)]
    return out


def read_teams(connection: Connection, dataset_id: int) -> list[Record]:
    statement = select(Team.__table__).where(Team.dataset_id == dataset_id).order_by(Team.position)
    return [from_row(r, TEAM) for r in _rows(connection, statement)]


def find_players(
    connection: Connection, dataset_id: int, club: str | None = None, role: str | None = None, name: str | None = None
) -> list[Record]:
    """Without the resampled scores, which make up most of a player's size."""
    columns = [c for c in Player.__table__.columns if c.name != "bootstrap"]
    statement = select(*columns).where(Player.dataset_id == dataset_id).order_by(Player.position)
    if club:
        statement = statement.where(Player.team_id == club)
    if role:
        statement = statement.where(Player.role == role)
    if name:
        statement = statement.where(Player.name.icontains(name, autoescape=True))
    fields = {k: v for k, v in PLAYER.items() if k != "bootstrap"}
    return [from_row(r, fields) for r in _rows(connection, statement)]


def read_player(connection: Connection, dataset_id: int, player_id: str) -> Record | None:
    statement = select(Player.__table__).where(Player.dataset_id == dataset_id, Player.id == player_id)
    row = connection.execute(statement).mappings().first()
    return from_row(row, PLAYER) if row else None
