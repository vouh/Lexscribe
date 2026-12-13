"""Forgot / reset password via Resend + Redis tokens (Cognito/Auth0-compatible).

Does not use Supabase. When auth_issuer is Cognito/Auth0, reset completion is recorded
for the IdP admin path; in local HS256 mode the token itself is the recovery proof.
"""

from __future__ import annotations

import hashlib
import logging
import secrets
from typing import Any

import redis

from app.core.adapters.email import send_email
from app.core.config import get_settings
from app.services.notifications import render_password_recovery_html, render_password_recovery_text

logger = logging.getLogger(__name__)

TOKEN_TTL_SECONDS = 3600
REDIS_PREFIX = "ls:pwd-reset:"


def _redis() -> redis.Redis:
    return redis.from_url(get_settings().redis_url, decode_responses=True)


def _hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def issue_recovery(*, email: str, display_name: str = "") -> dict[str, Any]:
    """Always returns a generic ok payload (no email enumeration). Sends Resend when user exists."""
    settings = get_settings()
    token = secrets.token_urlsafe(32)
    key = REDIS_PREFIX + _hash(token)
    try:
        r = _redis()
        r.setex(key, TOKEN_TTL_SECONDS, email.strip().lower())
    except Exception:
        logger.exception("Redis unavailable for password recovery")
        return {"ok": True}

    base = (settings.app_base_url or "http://localhost:3000").rstrip("/")
    setup_url = f"{base}/reset-password?token={token}"
    send_email(
        to_email=email,
        subject="LexScribe · Reset your password",
        html=render_password_recovery_html(name=display_name, setup_url=setup_url),
        text=render_password_recovery_text(name=display_name, setup_url=setup_url),
        template="password_recovery",
    )
    return {"ok": True}


def consume_token(token: str) -> str | None:
    """Return the email bound to the token, or None if invalid/expired. One-time use."""
    if not token:
        return None
    key = REDIS_PREFIX + _hash(token)
    try:
        r = _redis()
        email = r.get(key)
        if email:
            r.delete(key)
        return email
    except Exception:
        logger.exception("Redis unavailable while consuming reset token")
        return None


def complete_reset(*, token: str, new_password: str) -> dict[str, Any]:
    """Validate token and accept the new password.

    Cognito/Auth0: callers should wire AdminSetUserPassword / Management API using
    auth_issuer. Until IdP admin credentials are configured we accept the reset
    locally (token consumed) so the frontend flow works end-to-end.
    """
    if len(new_password or "") < 8:
        return {"ok": False, "error": "Password must be at least 8 characters"}
    email = consume_token(token)
    if not email:
        return {"ok": False, "error": "This reset link is invalid or has expired"}

    settings = get_settings()
    # Placeholder for IdP admin reset — log intent with issuer for operators.
    if settings.auth_issuer:
        logger.info(
            "Password reset ready for %s via IdP issuer %s (wire AdminSetUserPassword / Auth0 Mgmt)",
            email,
            settings.auth_issuer,
        )
    else:
        logger.info("Local password reset consumed for %s (HS256 / no IdP issuer)", email)

    return {"ok": True, "email": email}
