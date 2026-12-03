from functools import lru_cache
from typing import Literal

from pydantic_settings import BaseSettings, SettingsConfigDict


DEV_JWT_SECRET = "dev-only-insecure-secret-change-me-before-deploying"


class Settings(BaseSettings):
    """All configuration comes from environment variables (or a .env file)."""

    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    app_name: str = "Terrace API"
    database_url: str = "sqlite+aiosqlite:///./terrace.db"
    # Apply database migrations on startup. In production, run `alembic upgrade head` while deploying instead.
    auto_migrate: bool = True
    # Leave empty to use the in-process broadcaster (fine for one server).
    redis_url: str | None = None
    cors_origins: list[str] = ["http://localhost:3000"]

    # Live data
    data_provider: Literal["mock", "api_football", "football_data_org"] = "mock"
    api_football_key: str | None = None
    # football-data.org (free key: https://www.football-data.org/client/register). Free tier: 10 calls/min, scores delayed.
    football_data_org_key: str | None = None
    competitions: list[str] = ["PL", "CL", "BL1", "PD", "SA", "FL1"]  # football-data.org codes
    fixture_days: int = 10  # how far ahead to load fixtures
    fixture_sync_minutes: float = 30.0
    api_football_base_url: str = "https://v3.football.api-sports.io"
    poll_seconds: float = 15.0
    ingestion_enabled: bool = True

    # Translation of user comments
    translation_provider: Literal["none", "deepl", "llm"] = "none"
    deepl_api_key: str | None = None
    llm_base_url: str = "https://api.openai.com/v1"  # any OpenAI-compatible endpoint
    llm_api_key: str | None = None
    llm_model: str = "gpt-4o-mini"

    # Accounts / sessions
    jwt_secret: str = DEV_JWT_SECRET  # set a long random value in production
    session_cookie: str = "terrace_session"
    session_days: int = 14
    cookie_secure: bool = False  # True when served over HTTPS

    # Where browsers reach the API and the website (used for OAuth redirects).
    public_api_url: str = "http://localhost:8000"
    frontend_url: str = "http://localhost:3000"

    # Google sign-in (https://console.cloud.google.com/apis/credentials)
    google_client_id: str | None = None
    google_client_secret: str | None = None

    # Phone sign-in: "console" prints codes to the terminal (development); "twilio" sends real SMS.
    sms_provider: Literal["console", "twilio"] = "console"
    twilio_account_sid: str | None = None
    twilio_auth_token: str | None = None
    twilio_from_number: str | None = None

    default_locale: str = "en"
    supported_locales: list[str] = ["en", "de", "es", "fr"]


@lru_cache
def get_settings() -> Settings:
    return Settings()