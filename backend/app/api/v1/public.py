"""Public surface: password recovery and OTP (no auth required)."""

from fastapi import APIRouter, Response

from app.core.config import get_settings
from app.models import User
from app.models.enums import UserRole
from app.repositories import users as users_repo
from app.schemas.public import (
    ChangePasswordIn,
    LoginIn,
    OtpChallengeIn,
    OtpVerifyIn,
    PasswordRecoveryIn,
    PasswordResetIn,
    RegisterIn,
    RegisterOut,
    SessionOut,
)
from app.security.auth import local, otp
from app.security.auth import recovery as password_recovery
from app.security.auth.passwords import hash_password, verify_password
from app.security.rbac import CurrentUser, DbSession
from app.security.rbac.roles import PERMISSIONS, home_for

router = APIRouter(prefix="/public", tags=["public"])


def _session(user: User) -> SessionOut:
    return SessionOut(
        email=user.email,
        full_name=user.full_name,
        username=user.username,
        role=user.role.value,
        home=home_for(user.role),
        permissions=PERMISSIONS[user.role],
        super_admin=user.role == UserRole.SUPER_ADMIN,
        must_change_password=bool(user.must_change_password),
    )


def _set_session_cookie(response: Response, token: str, max_age: int) -> None:
    s = get_settings()
    response.set_cookie(
        s.session_cookie_name,
        token,
        max_age=max_age,
        httponly=True,
        samesite="lax",
        secure=s.environment != "development",
        path="/",
    )


@router.post("/login", response_model=SessionOut)
def login(body: LoginIn, response: Response, db: DbSession) -> SessionOut:
    """Development sign-in: sets the httpOnly session cookie the API reads on every request."""
    user, token, max_age = local.sign_in(db, body.email, body.password)
    _set_session_cookie(response, token, max_age)
    return _session(user)


@router.post("/register", response_model=RegisterOut, status_code=201)
def register(body: RegisterIn, db: DbSession) -> RegisterOut:
    """Self-registration (WAP-style): PENDING until an admin approves. No session cookie."""
    user = local.register(
        db,
        email=body.email,
        password=body.password,
        full_name=body.full_name,
        username=body.username,
        role=body.role,
    )
    return RegisterOut(
        ok=True,
        status=user.status.value,
        username=user.username,
        message="Your account was created and is awaiting admin approval. You cannot sign in until it is approved.",
    )


@router.get("/session", response_model=SessionOut)
def session(user: CurrentUser) -> SessionOut:
    """The signed-in account (401 when there is no valid session cookie or token)."""
    return _session(user)


@router.post("/logout")
def logout(response: Response) -> dict:
    response.delete_cookie(get_settings().session_cookie_name, path="/")
    return {"ok": True}


@router.post("/password-recovery")
def request_password_recovery(body: PasswordRecoveryIn, db: DbSession) -> dict:
    """Always returns ok — does not reveal whether the email exists."""
    user = users_repo.by_email(db, body.email)
    if user:
        password_recovery.issue_recovery(email=user.email, display_name=user.full_name)
    return {"ok": True}


@router.post("/password-reset")
def reset_password(body: PasswordResetIn) -> dict:
    if not body.token and not body.invite:
        return {"ok": False, "detail": "Reset link is missing a token"}
    result = password_recovery.complete_reset(
        token=body.token, invite=body.invite, new_password=body.new_password
    )
    if not result.get("ok"):
        return {"ok": False, "detail": result.get("error", "Reset failed")}
    return {"ok": True}


@router.post("/change-password")
def change_password(body: ChangePasswordIn, user: CurrentUser, db: DbSession) -> dict:
    """Signed-in password change (forced after admin invite / temporary password)."""
    if not verify_password(body.current_password, user.password_hash):
        from app.core.errors import Forbidden

        raise Forbidden("Current password is incorrect", code="BAD_CURRENT_PASSWORD")
    user.password_hash = hash_password(body.new_password)
    user.must_change_password = False
    db.commit()
    return {"ok": True}


@router.post("/otp/challenge")
def otp_challenge(body: OtpChallengeIn, db: DbSession) -> dict:
    user = users_repo.by_email(db, body.email)
    name = user.full_name if user else ""
    # Always attempt send for registered emails; generic response otherwise.
    if user:
        return otp.issue_otp(
            email=user.email,
            scope=body.scope,
            display_name=name,
            purpose="Sign-in verification code",
        )
    return {"ok": True, "resends_remaining": 0}


@router.post("/otp/verify")
def otp_verify(body: OtpVerifyIn) -> dict:
    ok = otp.verify_otp(email=body.email.strip().lower(), scope=body.scope, code=body.code)
    return {"ok": ok}
