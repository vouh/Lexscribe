"""Local development sign-in: email + password → HS256 session token in an httpOnly cookie.

Only active in the development environment when no identity provider (JWKS) is configured.
Production sign-in goes through Cognito/Auth0, whose tokens security/auth verifies.
"""

from datetime import UTC, datetime, timedelta

import jwt
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.errors import DomainError, Forbidden
from app.models import User
from app.models.enums import UserStatus
from app.repositories import users as users_repo
from app.security.auth.passwords import verify_password
from app.security.rbac.roles import custom_claims

SESSION_HOURS = 12


class LocalLoginUnavailable(DomainError):
    status_code = 503


class InvalidCredentials(DomainError):
    status_code = 401


def _require_enabled() -> str:
    s = get_settings()
    if s.environment != "development" or s.auth_jwks_url:
        raise LocalLoginUnavailable("Local sign-in is disabled; use the identity provider", code="LOCAL_LOGIN_DISABLED")
    if not s.jwt_secret:
        raise LocalLoginUnavailable("Set JWT_SECRET in backend/.env to enable local sign-in", code="JWT_SECRET_MISSING")
    return s.jwt_secret


def sign_in(db: Session, email: str, password: str) -> tuple[User, str, int]:
    """Return (user, token, max_age_seconds) or raise. The error never says which part was wrong."""
    secret = _require_enabled()
    user = users_repo.by_email(db, email)
    if user is None or not verify_password(password, user.password_hash):
        raise InvalidCredentials("Email or password is incorrect", code="INVALID_CREDENTIALS")
    if user.status != UserStatus.ACTIVE:
        raise Forbidden(f"Account is {user.status}", code="ACCOUNT_INACTIVE")

    max_age = SESSION_HOURS * 3600
    now = datetime.now(UTC)
    claims = {
        "sub": user.auth_provider_id,
        "iat": now,
        "exp": now + timedelta(seconds=max_age),
        **custom_claims(user_id=str(user.id), role=user.role, email=user.email, full_name=user.full_name),
    }
    if user.mfa_enabled:
        # MFA enrolment is recorded on the account; email OTP challenge is wired separately (security/auth/otp).
        claims["amr"] = ["pwd", "mfa"]
    return user, jwt.encode(claims, secret, algorithm="HS256"), max_age
