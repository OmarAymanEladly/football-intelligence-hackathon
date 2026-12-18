"""Entry point. Vercel and uvicorn both look for `app` in this file."""

from tacticly_api.api import app

__all__ = ["app"]
