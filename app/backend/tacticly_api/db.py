from functools import lru_cache

from sqlalchemy import Engine, NullPool, create_engine

from .config import get_settings

# Transaction poolers such as Neon's may hand each transaction to another server connection,
# where a statement prepared earlier does not exist.
NO_PREPARED_STATEMENTS = {"prepare_threshold": None}


@lru_cache
def api_engine() -> Engine:
    """Small pool: each serverless instance has its own, and the database sleeps when idle."""
    return create_engine(
        get_settings().api_url,
        pool_size=2,
        max_overflow=3,
        pool_pre_ping=True,
        pool_recycle=240,
        connect_args={"connect_timeout": 8, **NO_PREPARED_STATEMENTS},
    )


def admin_engine() -> Engine:
    """For one-off commands: connections close as soon as they are released."""
    return create_engine(
        get_settings().admin_url, poolclass=NullPool, connect_args={"connect_timeout": 15, **NO_PREPARED_STATEMENTS}
    )
