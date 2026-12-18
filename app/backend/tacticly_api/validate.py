"""Checks a file before it may replace the current dataset. The rules match the browser's (frontend/src/engine/adapter.ts),
plus the links between records that the tables rely on."""

import json
import math
from typing import Any

from .records import PLAYER_MATCH, SHOT, is_number


class InvalidDataset(ValueError):
    def __init__(self, errors: list[str]):
        super().__init__("; ".join(errors[:5]))
        self.errors = errors


def _reject_constant(name: str) -> None:
    raise ValueError(f"{name} is not allowed")


def _finite(text: str) -> float:
    value = float(text)
    if not math.isfinite(value):
        raise ValueError(f"{text} is too large")
    return value


def parse(text: str) -> Any:
    try:
        raw = json.loads(text, parse_constant=_reject_constant, parse_float=_finite)
    except (ValueError, RecursionError) as error:
        raise InvalidDataset([f"The file is not valid JSON: {error}"]) from error
    if "\\u0000" in text or "\x00" in text:
        raise InvalidDataset(["The file contains a null character, which Postgres cannot store"])
    return raw


def check(raw: Any) -> None:
    """Raises InvalidDataset with every problem found."""
    errors: list[str] = []
    if not isinstance(raw, dict):
        raise InvalidDataset(["The file must contain one JSON object"])

    def records(key: str, required: bool) -> list[dict[str, Any]]:
        value = raw.get(key)
        if value is None and not required:
            return []
        if not isinstance(value, list) or (required and not value):
            errors.append(f"{key} is missing or empty" if required else f"{key} must be a list")
            return []
        good = [x for x in value if isinstance(x, dict)]
        if len(good) != len(value):
            errors.append(f"{key} contains something that is not an object")
        return good

    def ids(rows: list[dict[str, Any]], what: str) -> set[str]:
        seen: set[str] = set()
        for i, row in enumerate(rows):
            key = row.get("id")
            if not isinstance(key, str) or not key or not isinstance(row.get("name"), str) or not row["name"]:
                errors.append(f"{what} {i + 1} has no text id or name")
                continue
            if key in seen:
                errors.append(f"Duplicate {what} id {key}")
            seen.add(key)
        return seen

    for key in ("meta", "validation", "playerMatches"):
        if raw.get(key) is not None and not isinstance(raw[key], dict):
            errors.append(f"{key} must be an object")
    teams = ids(records("teams", required=True), "team")
    player_rows = records("players", required=True)
    players = ids(player_rows, "player")
    for p in player_rows:
        if not isinstance(p.get("teamId"), str) or p["teamId"] not in teams:
            errors.append(f"{p.get('name') or p.get('id')}: unknown teamId {p.get('teamId')}")
    matches = records("matches", required=False)
    for i, m in enumerate(matches):
        for side in ("home", "away"):
            if not isinstance(m.get(side), str) or m[side] not in teams:
                errors.append(f"match {i}: unknown {side} team {m.get(side)}")

    def line(values: Any, columns: tuple[str, ...], where: str, text_first: bool = False) -> bool:
        if not isinstance(values, list) or len(values) != len(columns):
            errors.append(f"{where} must have {len(columns)} values")
            return False
        numbers = values[1:] if text_first else values
        match = numbers[0]
        if not isinstance(match, int) or isinstance(match, bool) or not 0 <= match < len(matches):
            errors.append(f"{where} points to match {match}, which does not exist")
            return False
        if any(v is not None and not is_number(v) for v in numbers):
            errors.append(f"{where} contains something that is not a number")
            return False
        return True

    by_player = raw.get("playerMatches")
    for player, lines in (by_player if isinstance(by_player, dict) else {}).items():
        if player not in players:
            errors.append(f"playerMatches: unknown player {player}")
        if not isinstance(lines, list):
            errors.append(f"playerMatches of {player} must be a list")
            continue
        for k, values in enumerate(lines):
            line(values, PLAYER_MATCH, f"playerMatches of {player}, record {k + 1},")
    shots = raw.get("shots")
    if shots is not None and not isinstance(shots, list):
        errors.append("shots must be a list")
    for k, values in enumerate(shots if isinstance(shots, list) else []):
        where = f"shot {k + 1}"
        if line(values, SHOT, where, text_first=True) and (not isinstance(values[0], str) or values[0] not in players):
            errors.append(f"{where}: unknown player {values[0]}")
    if errors:
        raise InvalidDataset(errors)
