"""Admin account invites — shareable set-password link (WAP account_invite port).

Prefers a Redis one-time token (shared with password recovery). If Redis is down,
falls back to a signed JWT invite so admins can still copy and share a setup URL.
"""

from __future__ import annotations

import hashlib
import logging
import secrets
from datetime import UTC, datetime, timedelta
from typing import Any

import jwt
import redis

from app.core.adapters.email import send_email
from app.core.config import get_settings
from app.services.notifications import (
    render_account_invite_html,
    render_account_invite_text,
)

logger = logging.getLogger(__name__)

TOKEN_TTL_SECONDS = 72 * 3600  # 3 days for invites
REDIS_PREFIX = "ls:pwd-reset:"  # shared with recovery so /reset-password works

ROLE_LABELS = {
    "client": "a Client",
    "transcriber": "a Transcriber",
    "proofreader": "a Proofreader",
    "certifier": "a Certifier",
    "admin": "an Admin",
    "super_admin": "a Super Admin",
}


def _redis() -> redis.Redis:
    return redis.from_url(get_settings().redis_url, decode_responses=True)


def _hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def generate_placeholder_password() -> str:
    """Unguessable stand-in — nobody is told this; the invite link is the way in."""
    return secrets.token_urlsafe(32)


def mint_invite_url(*, email: str) -> str | None:
    """Return an absolute setup URL. Redis token when available; else signed JWT invite."""
    settings = get_settings()
    base = (settings.app_base_url or "http://localhost:3000").rstrip("/")
    email_n = email.strip().lower()

    token = secrets.token_urlsafe(32)
    key = REDIS_PREFIX + _hash(token)
    try:
        _redis().setex(key, TOKEN_TTL_SECONDS, email_n)
        return f"{base}/reset-password?token={token}"
    except redis.RedisError:
        logger.warning("Redis unavailable for invite — using signed JWT invite link")

    if not settings.jwt_secret:
        return None
    now = datetime.now(UTC)
    invite = jwt.encode(
        {
            "purpose": "invite",
            "email": email_n,
            "iat": now,
            "exp": now + timedelta(seconds=TOKEN_TTL_SECONDS),
        },
        settings.jwt_secret,
        algorithm="HS256",
    )
    return f"{base}/reset-password?invite={invite}"


def consume_invite_jwt(invite: str) -> str | None:
    """Validate a signed invite JWT and return the email, or None."""
    settings = get_settings()
    if not invite or not settings.jwt_secret:
        return None
    try:
        claims = jwt.decode(invite, settings.jwt_secret, algorithms=["HS256"])
        if claims.get("purpose") != "invite":
            return None
        email = claims.get("email")
        return email.strip().lower() if isinstance(email, str) else None
    except jwt.PyJWTError:
        return None


def deliver_account_invite(
    *,
    to_email: str,
    display_name: str,
    role: str,
    setup_url: str | None = None,
) -> dict[str, Any]:
    """Email the invite when possible; always returns invite_url for the admin to copy."""
    url = setup_url or mint_invite_url(email=to_email)
    if not url:
        return {"ok": False, "invite_url": None, "emailed": False}

    role_label = ROLE_LABELS.get(role, "a LexScribe team member")
    send_email(
        to_email=to_email,
        subject="LexScribe · Finish setting up your account",
        html=render_account_invite_html(name=display_name, setup_url=url, role_label=role_label),
        text=render_account_invite_text(name=display_name, setup_url=url, role_label=role_label),
        template="account_invite",
    )
    return {"ok": True, "invite_url": url, "emailed": True}
