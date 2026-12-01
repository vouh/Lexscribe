"""Settings, environment loading and feature flags (Core 1)."""

from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    app_name: str = "LexScribe Central Platform Core"
    environment: str = "development"
    database_url: str = "postgresql+psycopg://lexscribe:lexscribe@localhost:5432/lexscribe"
    redis_url: str = "redis://localhost:6379/0"
    cors_origins: list[str] = ["http://localhost:3000"]

    # Cloudflare R2 (S3-compatible)
    r2_endpoint_url: str = ""
    r2_bucket: str = "lexscribe-private"

    # AI segments below this confidence are flagged for human review
    ai_confidence_threshold: float = 0.85


@lru_cache
def get_settings() -> Settings:
    return Settings()
