"""Proof that an email address passed OTP verification, carried from the verify step to registration.

A short-lived HS256 token bound to one email and one purpose; registration rejects any other email.
"""

from datetime import UTC, datetime, timedelta

import jwt

from app.core.config import get_settings
from app.core.errors import DomainError

PROOF_MINUTES = 30
_PURPOSE = "register_email"


class EmailNotVerified(DomainError):
    status_code = 400


def _secret() -> str:
    secret = get_settings().jwt_secret
    if not secret:
        raise DomainError("Set JWT_SECRET in backend/.env to enable sign-up", code="JWT_SECRET_MISSING")
    return secret


def issue(email: str) -> str:
    now = datetime.now(UTC)
    claims = {"sub": email.strip().lower(), "purpose": _PURPOSE, "iat": now, "exp": now + timedelta(minutes=PROOF_MINUTES)}
    return jwt.encode(claims, _secret(), algorithm="HS256")


def require(token: str | None, email: str) -> None:
    """Raise unless `token` proves this exact email was verified in the last PROOF_MINUTES."""
    if not token:
        raise EmailNotVerified("Verify your email address first", code="EMAIL_NOT_VERIFIED")
    try:
        claims = jwt.decode(token, _secret(), algorithms=["HS256"], options={"require": ["exp", "sub"]})
    except jwt.ExpiredSignatureError as exc:
        raise EmailNotVerified("Your email verification expired. Start again.", code="EMAIL_PROOF_EXPIRED") from exc
    except jwt.PyJWTError as exc:
        raise EmailNotVerified("Verify your email address first", code="EMAIL_NOT_VERIFIED") from exc
    if claims.get("purpose") != _PURPOSE or claims.get("sub") != email.strip().lower():
        raise EmailNotVerified("Verify your email address first", code="EMAIL_NOT_VERIFIED")
