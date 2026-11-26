from functools import lru_cache
from typing import Literal

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """All configuration comes from environment variables (or a .env file)."""

    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    app_name: str = "Terrace API"
    database_url: str = "sqlite+aiosqlite:///./terrace.db"
    # Leave empty to use the in-process broadcaster (fine for one server).
    redis_url: str | None = None
    cors_origins: list[str] = ["http://localhost:3000"]

    # Live data
    data_provider: Literal["mock", "api_football"] = "mock"
    api_football_key: str | None = None
    api_football_base_url: str = "https://v3.football.api-sports.io"
    poll_seconds: float = 15.0
    ingestion_enabled: bool = True

    # Translation of user comments
    translation_provider: Literal["none", "deepl", "llm"] = "none"
    deepl_api_key: str | None = None
    llm_base_url: str = "https://api.openai.com/v1"  # any OpenAI-compatible endpoint
    llm_api_key: str | None = None
    llm_model: str = "gpt-4o-mini"

    default_locale: str = "en"
    supported_locales: list[str] = ["en", "de", "es", "fr"]


@lru_cache
def get_settings() -> Settings:
    return Settings()
