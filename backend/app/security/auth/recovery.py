"""Forgot / reset password via Resend + Redis tokens (Cognito/Auth0-compatible).

Does not use Supabase. Invite and recovery share the same token store so
/reset-password works for both admin invites and forgot-password emails.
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
    """Always returns a generic ok payload (no email enumeration). Sends Resend when possible."""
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


def complete_reset(*, token: str | None = None, invite: str | None = None, new_password: str) -> dict[str, Any]:
    """Validate token or invite JWT, update password hash, clear must_change_password."""
    if len(new_password or "") < 8:
        return {"ok": False, "error": "Password must be at least 8 characters"}

    email = consume_token(token) if token else None
    if not email and invite:
        from app.security.auth.invite import consume_invite_jwt

        email = consume_invite_jwt(invite)
    if not email:
        return {"ok": False, "error": "This reset link is invalid or has expired"}

    from app.repositories import users as users_repo
    from app.repositories.session import get_sessionmaker
    from app.security.auth.passwords import hash_password

    with get_sessionmaker()() as db:
        user = users_repo.by_email(db, email)
        if user is None:
            return {"ok": False, "error": "Account not found"}
        user.password_hash = hash_password(new_password)
        user.must_change_password = False
        db.commit()

    settings = get_settings()
    if settings.auth_issuer:
        logger.info(
            "Password reset applied for %s (IdP issuer %s — wire AdminSetUserPassword when ready)",
            email,
            settings.auth_issuer,
        )
    return {"ok": True, "email": email}
