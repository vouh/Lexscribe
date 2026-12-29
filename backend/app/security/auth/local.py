"""Our own sign-in: email + password → HS256 session token in an httpOnly cookie.

Used unless an identity provider (JWKS) is configured. Google sign-in (google.py) ends in the same session.
"""

import hashlib
import hmac
import re
import uuid
from datetime import UTC, datetime, timedelta

import jwt
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.errors import Conflict, DomainError, Forbidden
from app.models import User
from app.models.enums import UserStatus
from app.repositories import users as users_repo
from app.security.auth import attempts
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


def require_enabled() -> str:
    s = get_settings()
    if s.auth_jwks_url:
        raise LocalLoginUnavailable("Local sign-in is disabled; use the identity provider", code="LOCAL_LOGIN_DISABLED")
    if not s.session_secret:
        raise LocalLoginUnavailable("Set JWT_SECRET (32 characters or more) to enable sign-in", code="JWT_SECRET_MISSING")
    return s.session_secret


def password_mark(user: User) -> str:
    """Changes whenever the password does. It is in every session, so a new password ends the old ones."""
    return hmac.new(get_settings().session_secret.encode(), (user.password_hash or "").encode(), hashlib.sha256).hexdigest()[:32]


def issue_token(user: User) -> tuple[str, int]:
    secret = require_enabled()
    max_age = SESSION_HOURS * 3600
    now = datetime.now(UTC)
    claims = {
        "sub": user.auth_provider_id,
        "pwm": password_mark(user),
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


def code_required(user: User) -> bool:
    return user.mfa_enabled and get_settings().login_mfa_required


def check_code(user: User, code: str) -> None:
    from app.security.auth import otp

    if not otp.verify_otp(email=user.email, scope=MFA_SCOPE, code=code):
        raise InvalidCredentials("That code is wrong or has expired", code="MFA_INVALID")


def send_code(user: User) -> None:
    from app.security.auth import otp

    result = otp.issue_otp(
        email=user.email, scope=MFA_SCOPE, display_name=user.full_name, purpose="Sign-in verification code"
    )
    if not result.get("ok"):
        raise DomainError(result.get("error", "Could not send the code"), code="OTP_SEND_FAILED")


def second_factor(user: User, code: str | None) -> None:
    """Email a code on the first attempt; accept the sign-in only with that code."""
    if code:
        check_code(user, code)
        return
    send_code(user)
    raise InvalidCredentials("Enter the 6-digit code we emailed you", code="MFA_REQUIRED")


def check_status(user: User) -> None:
    if user.status == UserStatus.PENDING:
        raise Forbidden(
            "Your account is awaiting admin approval. You will be able to sign in once it is approved.",
            code="ACCOUNT_PENDING",
        )
    if user.status != UserStatus.ACTIVE:
        raise Forbidden(f"Account is {user.status}", code="ACCOUNT_INACTIVE")


def sign_in(db: Session, email: str, password: str, code: str | None = None, address: str = "unknown") -> tuple[User, str, int]:
    """Return (user, token, max_age_seconds) or raise. The error never says which part was wrong."""
    require_enabled()
    attempts.start(email, address)
    user = users_repo.by_email(db, email)
    if user is None or not verify_password(password, user.password_hash):
        raise InvalidCredentials("Email or password is incorrect", code="INVALID_CREDENTIALS")
    attempts.succeeded(email, address)
    check_status(user)
    if code_required(user):
        second_factor(user, code)
    token, max_age = issue_token(user)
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
    require_enabled()
    email_n = email.strip().lower()
    email_proof_check(email_proof, email_n)
    username_n = username.strip()
    if not _USERNAME_RE.match(username_n):
        raise DomainError(
            "Username must start with a letter and use only letters, numbers, . _ -",
            code="INVALID_USERNAME",
        )
    # People sign up as a client or an expert. Only an admin gives out working or admin roles.
    from app.services.users import SELF_REGISTER_ROLES

    role_enum = SELF_REGISTER_ROLES.get(role)
    if role_enum is None:
        raise Forbidden("Choose Client or Expert", code="ROLE_NOT_ALLOWED")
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
