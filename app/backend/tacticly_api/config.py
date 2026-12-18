from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Read from the environment, or from a .env file when working locally."""

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    database_url: str
    # Neon gives a second address that skips its connection pooler. Migrations and loading need it.
    database_url_unpooled: str | None = None

    @property
    def api_url(self) -> str:
        return with_driver(self.database_url)

    @property
    def admin_url(self) -> str:
        return with_driver(self.database_url_unpooled or self.database_url)


def with_driver(url: str) -> str:
    """Hosts hand out postgres:// or postgresql:// addresses, which SQLAlchemy would open with psycopg2."""
    for prefix in ("postgres://", "postgresql://"):
        if url.startswith(prefix):
            return "postgresql+psycopg://" + url.removeprefix(prefix)
    return url


@lru_cache
def get_settings() -> Settings:
    return Settings()  # type: ignore[call-arg]  # values come from the environment
