"""Turns contract records into table rows and back, without losing anything."""

from typing import Any

Record = dict[str, Any]

# contract field -> (column, type). Adding a field to the contract does not need a new column: it goes to `extra`.
TEAM = {
    "id": ("id", str),
    "name": ("name", str),
    "matches": ("matches", int),
    "minutesAvailable": ("minutes_available", float),
    "possession": ("possession", float),
    "points": ("points", float),
    "gf": ("goals_for", float),
    "ga": ("goals_against", float),
    "xgFor": ("xg_for", float),
    "xgAgainst": ("xg_against", float),
    "totals": ("totals", dict),
}
PLAYER = {
    "id": ("id", str),
    "name": ("name", str),
    "teamId": ("team_id", str),
    "position": ("role", str),
    "minutes": ("minutes", float),
    "stats": ("stats", dict),
    "participation": ("participation", dict),
    "bootstrap": ("bootstrap", dict),
}
MATCH = {
    "id": ("id", str),
    "md": ("round", int),
    "home": ("home_id", str),
    "away": ("away_id", str),
    "hg": ("home_goals", int),
    "ag": ("away_goals", int),
    "hxg": ("home_xg", float),
    "axg": ("away_xg", float),
}
PLAYER_MATCH = ("match_position", "minutes", "match_index", "goals", "assists")
SHOT = ("player_id", "match_position", "minute", "x", "y", "xg", "outcome")

Fields = dict[str, tuple[str, type]]
INT4 = 2**31
EXACT = 2**53  # larger whole numbers would be rounded in a double column


def is_number(value: object) -> bool:
    return isinstance(value, int | float) and not isinstance(value, bool)


def _fits(value: object, kind: type) -> bool:
    if kind is float:
        return isinstance(value, float) or (is_number(value) and abs(value) <= EXACT)  # type: ignore[operator]
    if kind is int:
        return isinstance(value, int) and not isinstance(value, bool) and -INT4 <= value < INT4
    return isinstance(value, kind)


def to_row(record: Record, fields: Fields) -> Record:
    row: Record = {column: None for column, _ in fields.values()}
    extra: Record = {}
    for key, value in record.items():
        column, kind = fields.get(key, (None, None))
        if column and kind and _fits(value, kind):
            row[column] = value
        else:
            extra[key] = value
    return {**row, "extra": extra}


def tidy(value: Any) -> Any:
    """Double columns return 59.0 for 59. The number is the same; the shorter form keeps the response small."""
    return int(value) if isinstance(value, float) and value.is_integer() else value


def from_row(row: Any, fields: Fields) -> Record:
    record = {key: tidy(row[column]) for key, (column, _) in fields.items() if row[column] is not None}
    return {**record, **row["extra"]}
