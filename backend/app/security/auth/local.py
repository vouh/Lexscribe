"""Local development sign-in: email + password → HS256 session token in an httpOnly cookie.

Only active in the development environment when no identity provider (JWKS) is configured.
Production sign-in goes through Cognito/Auth0, whose tokens security/auth verifies.
"""

import re
import uuid
from datetime import UTC, datetime, timedelta

import jwt
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.errors import Conflict, DomainError, Forbidden
from app.models import User
from app.models.enums import UserRole, UserStatus
from app.repositories import users as users_repo
from app.security.auth.email_proof import require as email_proof_check
from app.security.auth.passwords import hash_password, verify_password
from app.security.rbac.roles import custom_claims

SESSION_HOURS = 12
MFA_SCOPE = "mfa-login"
_USERNAME_RE = re.compile(r"^[A-Za-z][A-Za-z0-9._-]{1,63}$")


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


def _issue_token(user: User, secret: str) -> tuple[str, int]:
    max_age = SESSION_HOURS * 3600
    now = datetime.now(UTC)
    claims = {
        "sub": user.auth_provider_id,
        "iat": now,
        "exp": now + timedelta(seconds=max_age),
        **custom_claims(
            user_id=str(user.id),
            role=user.role,
            email=user.email,
            full_name=user.full_name,
            username=user.username,
        ),
    }
    if user.mfa_enabled:
        claims["amr"] = ["pwd", "mfa"]
    return jwt.encode(claims, secret, algorithm="HS256"), max_age


def _second_factor(user: User, code: str | None) -> None:
    """Email a code on the first attempt; accept the sign-in only with that code."""
    from app.security.auth import otp

    if code:
        if not otp.verify_otp(email=user.email, scope=MFA_SCOPE, code=code):
            raise InvalidCredentials("That code is wrong or has expired", code="MFA_INVALID")
        return
    result = otp.issue_otp(
        email=user.email, scope=MFA_SCOPE, display_name=user.full_name, purpose="Sign-in verification code"
    )
    if not result.get("ok"):
        raise DomainError(result.get("error", "Could not send the code"), code="OTP_SEND_FAILED")
    raise InvalidCredentials("Enter the 6-digit code we emailed you", code="MFA_REQUIRED")


def sign_in(db: Session, email: str, password: str, code: str | None = None) -> tuple[User, str, int]:
    """Return (user, token, max_age_seconds) or raise. The error never says which part was wrong."""
    secret = _require_enabled()
    user = users_repo.by_email(db, email)
    if user is None or not verify_password(password, user.password_hash):
        raise InvalidCredentials("Email or password is incorrect", code="INVALID_CREDENTIALS")
    if user.status == UserStatus.PENDING:
        raise Forbidden(
            "Your account is awaiting admin approval. You will be able to sign in once it is approved.",
            code="ACCOUNT_PENDING",
        )
    if user.status != UserStatus.ACTIVE:
        raise Forbidden(f"Account is {user.status}", code="ACCOUNT_INACTIVE")
    if user.mfa_enabled and get_settings().login_mfa_required:
        _second_factor(user, code)
    token, max_age = _issue_token(user, secret)
    return user, token, max_age


def register(
    db: Session,
    *,
    email: str,
    password: str,
    full_name: str,
    username: str,
    role: str = "client",
    email_proof: str | None = None,
) -> User:
    """Self-registration (WAP-style): PENDING until an admin approves. No session cookie.

    The email must have passed OTP verification first (`email_proof` from POST /public/register/verify).
    """
    _require_enabled()
    email_n = email.strip().lower()
    email_proof_check(email_proof, email_n)
    username_n = username.strip()
    if not _USERNAME_RE.match(username_n):
        raise DomainError(
            "Username must start with a letter and use only letters, numbers, . _ -",
            code="INVALID_USERNAME",
        )
    try:
        role_enum = UserRole(role)
    except ValueError as exc:
        raise DomainError("Invalid role", code="INVALID_ROLE") from exc
    # Self-serve may request client or worker roles; admins are never self-registered.
    from app.services.users import SELF_REGISTER_ROLES

    if role_enum not in SELF_REGISTER_ROLES:
        raise Forbidden("Self-registration cannot create staff admin accounts", code="ROLE_NOT_ALLOWED")
    if users_repo.by_email(db, email_n):
        raise Conflict("An account with that email already exists", code="EMAIL_TAKEN")
    if users_repo.by_username(db, username_n):
        raise Conflict("That username is already taken", code="USERNAME_TAKEN")

    user = User(
        id=uuid.uuid4(),
        email=email_n,
        full_name=full_name.strip(),
        username=username_n,
        role=role_enum,
        auth_provider_id=f"local:{email_n}",
        mfa_enabled=False,
        status=UserStatus.PENDING,
        password_hash=hash_password(password),
    )
    db.add(user)
    users_repo.flush_account(db)
    db.commit()
    db.refresh(user)
    return user
