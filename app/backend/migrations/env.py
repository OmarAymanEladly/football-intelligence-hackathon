"""Run by hand with `alembic upgrade head`. Never part of a build, so a preview cannot change the live database."""

from alembic import context

from tacticly_api.db import admin_engine
from tacticly_api.models import Base

if context.is_offline_mode():
    context.configure(dialect_name="postgresql", target_metadata=Base.metadata, literal_binds=True)
    with context.begin_transaction():
        context.run_migrations()
else:
    with admin_engine().connect() as connection:
        context.configure(connection=connection, target_metadata=Base.metadata, compare_type=True)
        with context.begin_transaction():
            context.run_migrations()
