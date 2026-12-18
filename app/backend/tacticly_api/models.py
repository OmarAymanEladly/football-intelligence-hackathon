"""Tables.

Every row keeps the source record without loss. A field with a usable value sits in its own column. Anything else,
including a field that was explicitly null or one this version does not know, stays in `extra`. So a NULL column means
"not in this column", never zero, and missing and null remain different.
"""

from datetime import datetime
from typing import Any

from sqlalchemy import BigInteger, Double, ForeignKey, ForeignKeyConstraint, Identity, Index, Integer, Text, func
from sqlalchemy.dialects.postgresql import JSONB, TIMESTAMP
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column

Json = JSONB(none_as_null=True)


class Base(DeclarativeBase):
    type_annotation_map = {str: Text, float: Double, int: Integer, dict[str, Any]: Json, list[Any]: Json}


class Dataset(Base):
    __tablename__ = "datasets"

    id: Mapped[int] = mapped_column(BigInteger, Identity(always=True), primary_key=True)
    loaded_at: Mapped[datetime] = mapped_column(TIMESTAMP(timezone=True), server_default=func.now())
    checksum: Mapped[str]
    extra: Mapped[dict[str, Any]]


class Team(Base):
    __tablename__ = "teams"

    dataset_id: Mapped[int] = mapped_column(ForeignKey("datasets.id", ondelete="CASCADE"), primary_key=True)
    id: Mapped[str] = mapped_column(primary_key=True)
    position: Mapped[int]
    name: Mapped[str]
    matches: Mapped[int | None]
    minutes_available: Mapped[float | None]
    possession: Mapped[float | None]
    points: Mapped[float | None]
    goals_for: Mapped[float | None]
    goals_against: Mapped[float | None]
    xg_for: Mapped[float | None]
    xg_against: Mapped[float | None]
    totals: Mapped[dict[str, Any] | None]
    extra: Mapped[dict[str, Any]]


class Player(Base):
    __tablename__ = "players"
    __table_args__ = (
        ForeignKeyConstraint(["dataset_id", "team_id"], ["teams.dataset_id", "teams.id"], ondelete="CASCADE"),
        Index("players_team", "dataset_id", "team_id"),
    )

    dataset_id: Mapped[int] = mapped_column(primary_key=True, type_=BigInteger)
    id: Mapped[str] = mapped_column(primary_key=True)
    position: Mapped[int]
    name: Mapped[str]
    team_id: Mapped[str]
    role: Mapped[str | None]
    minutes: Mapped[float | None]
    stats: Mapped[dict[str, Any] | None]
    participation: Mapped[dict[str, Any] | None]
    bootstrap: Mapped[dict[str, Any] | None]
    extra: Mapped[dict[str, Any]]


class Match(Base):
    """`position` is the index that player records and shots refer to."""

    __tablename__ = "matches"
    __table_args__ = (
        ForeignKeyConstraint(["dataset_id", "home_id"], ["teams.dataset_id", "teams.id"], ondelete="CASCADE"),
        ForeignKeyConstraint(["dataset_id", "away_id"], ["teams.dataset_id", "teams.id"], ondelete="CASCADE"),
    )

    dataset_id: Mapped[int] = mapped_column(primary_key=True, type_=BigInteger)
    position: Mapped[int] = mapped_column(primary_key=True)
    id: Mapped[str | None]
    round: Mapped[int | None]
    home_id: Mapped[str]
    away_id: Mapped[str]
    home_goals: Mapped[int | None]
    away_goals: Mapped[int | None]
    home_xg: Mapped[float | None]
    away_xg: Mapped[float | None]
    extra: Mapped[dict[str, Any]]


class PlayerMatch(Base):
    __tablename__ = "player_matches"
    __table_args__ = (
        ForeignKeyConstraint(["dataset_id", "player_id"], ["players.dataset_id", "players.id"], ondelete="CASCADE"),
        ForeignKeyConstraint(
            ["dataset_id", "match_position"], ["matches.dataset_id", "matches.position"], ondelete="CASCADE"
        ),
        Index("player_matches_match", "dataset_id", "match_position"),
    )

    dataset_id: Mapped[int] = mapped_column(primary_key=True, type_=BigInteger)
    player_id: Mapped[str] = mapped_column(primary_key=True)
    position: Mapped[int] = mapped_column(primary_key=True)
    match_position: Mapped[int]
    minutes: Mapped[float | None]
    match_index: Mapped[float | None]
    goals: Mapped[float | None]
    assists: Mapped[float | None]


class Shot(Base):
    __tablename__ = "shots"
    __table_args__ = (
        ForeignKeyConstraint(["dataset_id", "player_id"], ["players.dataset_id", "players.id"], ondelete="CASCADE"),
        ForeignKeyConstraint(
            ["dataset_id", "match_position"], ["matches.dataset_id", "matches.position"], ondelete="CASCADE"
        ),
        Index("shots_match", "dataset_id", "match_position"),
    )

    dataset_id: Mapped[int] = mapped_column(primary_key=True, type_=BigInteger)
    position: Mapped[int] = mapped_column(primary_key=True)
    player_id: Mapped[str]
    match_position: Mapped[int]
    minute: Mapped[float | None]
    x: Mapped[float | None]
    y: Mapped[float | None]
    xg: Mapped[float | None]
    outcome: Mapped[float | None]
