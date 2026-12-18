"""Checks a file before it may replace the current dataset. The rules match the browser's (frontend/src/engine/adapter.ts),
plus the links between records that the tables rely on."""

import json
import math
from typing import Any

from .records import EXACT, PLAYER_MATCH, SHOT, is_number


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


def _whole(text: str) -> int:
    value = int(text)
    if abs(value) > EXACT:
        raise ValueError(f"{text[:30]} is too large to keep exactly")
    return value


def parse(text: str) -> Any:
    try:
        raw = json.loads(text, parse_constant=_reject_constant, parse_float=_finite, parse_int=_whole)
        json.dumps(raw, ensure_ascii=False).encode()  # fails on broken characters, which Postgres refuses
    except (ValueError, RecursionError) as error:
        raise InvalidDataset([f"The file is not valid JSON: {error}"]) from error
    if "\\u0000" in text or "\x00" in text:
        raise InvalidDataset(["The file contains a null character, which Postgres cannot store"])
    return raw


def _shapes(raw: dict[str, Any], errors: list[str]) -> None:
    """The website reads these without checking them again. Every one of them may be missing or null."""

    def part(owner: Any, key: str, kind: type, where: str) -> Any:
        value = owner.get(key) if isinstance(owner, dict) else None
        if value is None or isinstance(value, kind):
            return value
        errors.append(f"{where}: {key} must be {'an object' if kind is dict else 'a list' if kind is list else 'text'}")
        return None

    def each(key: str) -> list[Any]:
        return raw[key] if isinstance(raw.get(key), list) else []

    for key in ("source", "label", "notice", "season", "competition", "format"):
        part(raw.get("meta"), key, str, "meta")
    for key in ("splitHalf", "recovery"):
        part(raw.get("validation"), key, dict, "validation")
    for i, team in enumerate(each("teams")):
        where = f"team {i + 1}"
        part(team, "totals", dict, where)
        part(team, "official", dict, where)
        colours = part(team, "colors", list, where) or []
        if not all(isinstance(c, str) for c in colours):
            errors.append(f"{where}: colors must be text")
    for i, player in enumerate(each("players")):
        where = f"player {i + 1}"
        part(player, "stats", dict, where)
        participation = part(player, "participation", dict, where)
        bootstrap = part(player, "bootstrap", dict, where)
        for level in ("segment", "match"):
            part(participation, level, dict, f"{where} participation")
            draws = part(bootstrap, level, dict, f"{where} bootstrap")
            if draws is None:
                continue
            lists = [draws.get(k) for k in ("ips", "tcs", "ris")]
            if not all(isinstance(x, list) and all(v is None or is_number(v) for v in x) for x in lists):
                errors.append(f"{where}: bootstrap {level} needs ips, tcs and ris as lists of numbers")
            elif len({len(x) for x in lists}) > 1:  # type: ignore[arg-type]
                errors.append(f"{where}: bootstrap {level} has lists of different lengths")
    for i, match in enumerate(each("matches")):
        for key in ("md", "hg", "ag", "hxg", "axg"):
            value = match.get(key) if isinstance(match, dict) else None
            if value is not None and not is_number(value):
                errors.append(f"match {i}: {key} must be a number")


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
    _shapes(raw, errors)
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
