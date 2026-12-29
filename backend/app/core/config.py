"""Settings, environment loading and feature flags (Core 1)."""

from functools import lru_cache
from pathlib import Path

from pydantic import AliasChoices, Field
from pydantic_settings import BaseSettings, SettingsConfigDict

_BACKEND_DIR = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    # Resolve independently of the API/worker's working directory. Machine-specific
    # backend settings take precedence over the shared project-root overlay.
    model_config = SettingsConfigDict(
        env_file=(_BACKEND_DIR / ".env", _BACKEND_DIR.parent / ".env.local", _BACKEND_DIR / ".env.local"),
        extra="ignore",
    )

    app_name: str = "LexScribe Central Platform Core"
    environment: str = "development"
    database_url: str = "postgresql+psycopg://lexscribe:lexscribe@localhost:5432/lexscribe"
    redis_url: str = "redis://localhost:6379/0"
    cors_origins: list[str] = ["http://localhost:3000", "http://localhost:3001"]

    # Identity provider (Cognito/Auth0). With a JWKS URL, RS256 tokens are verified against it;
    # without one, HS256 tokens signed with jwt_secret are accepted (local development only).
    auth_jwks_url: str = ""
    auth_issuer: str = ""
    auth_audience: str = ""
    jwt_secret: str = ""
    session_cookie_name: str = "ls_session"

    # Cloudflare R2 (S3-compatible)
    r2_endpoint_url: str = ""
    r2_bucket: str = "lexscribe-private"
    r2_access_key_id: str = ""
    r2_secret_access_key: str = ""
    r2_region: str = "auto"
    r2_force_path_style: bool = False
    presigned_url_ttl_seconds: int = 900
    stripe_secret_key: str = ""
    stripe_webhook_secret: str = ""
    # Testing only: the Pay button opens a pretend payment page and no money moves. Ignored in production.
    payments_simulated: bool = False
    clamav_host: str = ""
    clamav_port: int = 3310
    max_upload_bytes: int = 5_000_000_000
    # Backend public origin for local media URLs when R2 is not configured (seed demos).
    # Match the port you run uvicorn on (often 8001 when 8000 is taken).
    api_public_url: str = "http://127.0.0.1:8001"

    # AI segments below this confidence are flagged for human review
    ai_confidence_threshold: float = 0.85
    # Selected production model after the five-candidate benchmark (docs §1.1). Empty = none selected yet.
    ai_default_model: str = ""
    assemblyai_api_key: str = ""
    deepgram_api_key: str = ""
    # Google Gemini, used only to improve the wording of the analytics findings. Any of these names works.
    google_ai_api_key: str = Field(default="", validation_alias=AliasChoices("google_ai_api_key", "google_api_key", "gemini_api_key", "google_gemini_api_key"))
    google_ai_model: str = "gemini-3.5-flash-lite"
    # Our own GPU service for the open-weight models. Audio sent here counts as never leaving our control,
    # so this must never point at a third party.
    self_hosted_asr_url: str = ""
    self_hosted_asr_token: str = ""

    # Worker gates (ops plan §08): pre-shift assessment validity window
    preshift_assessment_valid_hours: int = 12
    qa_rubric_version: str = "v1"

    # Public site + Resend transactional email (SDD §18)
    app_base_url: str = "http://localhost:3000"
    resend_api_key: str = ""
    resend_from_email: str = "LexScribe <noreply@lexscribe.solutions>"
    otp_pepper: str = ""
    # Ask admins and workers for an emailed code after their password. Needs working email delivery.
    login_mfa_required: bool = True


@lru_cache
def get_settings() -> Settings:
    return Settings()
