"""Public surface: password recovery and OTP (no auth required)."""

from fastapi import APIRouter, Response
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.errors import Conflict, DomainError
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
    RegisterStartIn,
    RegisterStartOut,
    RegisterVerifyIn,
    RegisterVerifyOut,
    SessionOut,
    UsernameCheckIn,
)
from app.security.auth import email_proof, local, otp
from app.security.auth import recovery as password_recovery
from app.security.auth.passwords import hash_password, verify_password
from app.security.rbac import DbSession, SignedInUser
from app.security.rbac.roles import PERMISSIONS, home_for
from app.services import access, notify
from app.services.commercial_settings import public_pricing

router = APIRouter(prefix="/public", tags=["public"])


@router.get("/pricing")
def pricing(db: DbSession) -> dict:
    """Current public quote rate, maintained by admins for the separate client platform."""
    return public_pricing(db)


def _session(db: Session, user: User) -> SessionOut:
    permissions = [*PERMISSIONS[user.role], *sorted(access.permissions_for(db, user))]
    if user.role == UserRole.ADMIN and user.worker_profile is not None and user.mfa_enabled:
        permissions.append("worker:self")
    return SessionOut(
        email=user.email,
        full_name=user.full_name,
        username=user.username,
        role=user.role.value,
        home=home_for(user.role),
        permissions=permissions,
        super_admin=user.role == UserRole.SUPER_ADMIN,
        read_only=access.is_read_only(db, user),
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
    user, token, max_age = local.sign_in(db, body.email, body.password, body.code)
    _set_session_cookie(response, token, max_age)
    return _session(db, user)


@router.post("/register/start", response_model=RegisterStartOut)
def register_start(body: RegisterStartIn, db: DbSession) -> RegisterStartOut:
    """Sign-up step 1: email a 6-digit code to the address being registered."""
    email = body.email.strip().lower()
    if users_repo.by_email(db, email):
        raise Conflict("An account with that email already exists. Sign in instead.", code="EMAIL_TAKEN")
    result = otp.issue_otp(email=email, scope="register", purpose="Verify your email")
    if not result.get("ok"):
        raise DomainError(result.get("error", "Could not send the code"), code="OTP_SEND_FAILED")
    return RegisterStartOut(ok=True, resends_remaining=result.get("resends_remaining", 0))


@router.post("/register/verify", response_model=RegisterVerifyOut)
def register_verify(body: RegisterVerifyIn) -> RegisterVerifyOut:
    """Sign-up step 2: confirm the code; returns a short-lived proof the final register call must carry."""
    email = body.email.strip().lower()
    if not otp.verify_otp(email=email, scope="register", code=body.code):
        raise DomainError("That code is wrong or has expired", code="OTP_INVALID")
    return RegisterVerifyOut(email_proof=email_proof.issue(email))


@router.post("/register/username")
def register_username(body: UsernameCheckIn, db: DbSession) -> dict:
    """Sign-up step 3: say straight away when a username is taken."""
    email_proof.require(body.email_proof, body.email)
    if users_repo.by_username(db, body.username):
        raise Conflict("That username is already taken. Try another one.", code="USERNAME_TAKEN")
    return {"ok": True}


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
        email_proof=body.email_proof,
    )
    notify.send(db, notify.admins(db, "account_pending"), "account_pending", detail=body.role, href="/admin/settings?tab=users&status=pending")
    db.commit()
    return RegisterOut(
        ok=True,
        status=user.status.value,
        username=user.username,
        message="Your account was created and is awaiting admin approval. You cannot sign in until it is approved.",
    )


@router.get("/session", response_model=SessionOut)
def session(user: SignedInUser, db: DbSession) -> SessionOut:
    """The signed-in account (401 when there is no valid session cookie or token)."""
    return _session(db, user)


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
def change_password(body: ChangePasswordIn, user: SignedInUser, db: DbSession) -> dict:
    """Signed-in password change (forced after admin invite / temporary password)."""
    if not verify_password(body.current_password, user.password_hash):
        from app.core.errors import Forbidden

        raise Forbidden("Current password is incorrect", code="BAD_CURRENT_PASSWORD")
    if body.new_password == body.current_password:
        raise DomainError("Choose a password that is different from the current one", code="SAME_PASSWORD")
    user.password_hash = hash_password(body.new_password)
    user.must_change_password = False
    db.commit()
    return {"ok": True}


def _reject_reserved_scope(scope: str) -> None:
    """Sign-in and sign-up codes belong to their own flows; strangers must not request or burn them here."""
    if scope in {local.MFA_SCOPE, "register"}:
        raise DomainError("Unsupported code purpose", code="INVALID_SCOPE")


@router.post("/otp/challenge")
def otp_challenge(body: OtpChallengeIn, db: DbSession) -> dict:
    _reject_reserved_scope(body.scope)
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
    _reject_reserved_scope(body.scope)
    ok = otp.verify_otp(email=body.email.strip().lower(), scope=body.scope, code=body.code)
    return {"ok": ok}
