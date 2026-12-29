"""Public surface: password recovery and OTP (no auth required)."""

from fastapi import APIRouter, Request, Response
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.errors import Conflict, DomainError
from app.models import User
from app.models.enums import UserRole
from app.repositories import users as users_repo
from app.schemas.public import (
    ChangePasswordIn,
    GoogleCodeIn,
    GoogleFinishIn,
    GoogleOut,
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
from app.security.auth import email_proof, google, local, otp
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


GOOGLE_COOKIE = "ls_google"
GOOGLE_PATH = "/api/v1/public/google"


def _set_cookie(response: Response, name: str, value: str, max_age: int, path: str = "/") -> None:
    response.set_cookie(name, value, max_age=max_age, httponly=True, samesite="lax", secure=not get_settings().is_local, path=path)


def _set_session_cookie(response: Response, token: str, max_age: int) -> None:
    _set_cookie(response, get_settings().session_cookie_name, token, max_age)


@router.post("/login", response_model=SessionOut)
def login(body: LoginIn, request: Request, response: Response, db: DbSession) -> SessionOut:
    """Sets the httpOnly session cookie the API reads on every request."""
    address = request.client.host if request.client else "unknown"
    user, token, max_age = local.sign_in(db, body.email, body.password, body.code, address)
    _set_session_cookie(response, token, max_age)
    return _session(db, user)


@router.get("/sign-in-options")
def sign_in_options() -> dict:
    return {"google": google.available()}


@router.post("/google/start")
def google_start(response: Response) -> dict:
    """Google's sign-in page. The browser goes there and returns to /login/google."""
    url, note = google.start()
    _set_cookie(response, GOOGLE_COOKIE, note, google.MINUTES * 60, GOOGLE_PATH)
    return {"url": url}


def _google_signed_in(db: Session, response: Response, user: User, google_id: str) -> GoogleOut:
    google.connect(db, user, google_id)
    _set_session_cookie(response, *local.issue_token(user))
    response.delete_cookie(GOOGLE_COOKIE, path=GOOGLE_PATH)
    return GoogleOut(status="signed_in", session=_session(db, user))


@router.post("/google/finish", response_model=GoogleOut)
def google_finish(body: GoogleFinishIn, request: Request, response: Response, db: DbSession) -> GoogleOut:
    person = google.identity(body.code, body.state, request.cookies.get(GOOGLE_COOKIE))
    user = google.find_account(db, person)
    if user is None:
        # Google already proved the address, so sign-up can skip its emailed code. Approval still applies.
        response.delete_cookie(GOOGLE_COOKIE, path=GOOGLE_PATH)
        proof = email_proof.issue(person["email"]) if person["trusted"] else None
        return GoogleOut(status="no_account", email=person["email"], full_name=person["name"], email_proof=proof)
    if google.needs_code(user, person):
        local.send_code(user)
        _set_cookie(response, GOOGLE_COOKIE, google.hold(user, person), google.MINUTES * 60, GOOGLE_PATH)
        return GoogleOut(status="code_required", email=user.email)
    return _google_signed_in(db, response, user, person["id"])


@router.post("/google/code", response_model=GoogleOut)
def google_code(body: GoogleCodeIn, request: Request, response: Response, db: DbSession) -> GoogleOut:
    """The emailed code after Google, or a fresh one when none is given."""
    user, google_id = google.held(db, request.cookies.get(GOOGLE_COOKIE))
    if not body.code:
        local.send_code(user)
        return GoogleOut(status="code_required", email=user.email)
    local.check_code(user, body.code)
    return _google_signed_in(db, response, user, google_id)


@router.post("/register/start", response_model=RegisterStartOut)
def register_start(body: RegisterStartIn, request: Request, db: DbSession) -> RegisterStartOut:
    """Sign-up step 1: email a 6-digit code to the address being registered."""
    from app.security.auth import attempts
    attempts.rate("registration-address", request.client.host if request.client else "unknown", limit=20)
    attempts.rate("registration-email", body.email, limit=5)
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
    if body.intake_token and body.role == "client":
        from app.services import leads
        leads.validate_registration_token(db, body.intake_token)
    user = local.register(
        db,
        email=body.email,
        password=body.password,
        full_name=body.full_name,
        username=body.username,
        role=body.role,
        email_proof=body.email_proof,
    )
    if body.intake_token and body.role == "client":
        from app.services import leads
        leads.attach(db, user, body.intake_token)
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
def request_password_recovery(body: PasswordRecoveryIn, request: Request, db: DbSession) -> dict:
    """Always returns ok — does not reveal whether the email exists."""
    from app.security.auth import attempts
    attempts.rate("password-recovery-address", request.client.host if request.client else "unknown", limit=20)
    attempts.rate("password-recovery-email", body.email, limit=5)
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
def change_password(body: ChangePasswordIn, response: Response, user: SignedInUser, db: DbSession) -> dict:
    """Signed-in password change (forced after admin invite / temporary password). Signs out every other device."""
    if not verify_password(body.current_password, user.password_hash):
        from app.core.errors import Forbidden

        raise Forbidden("Current password is incorrect", code="BAD_CURRENT_PASSWORD")
    if body.new_password == body.current_password:
        raise DomainError("Choose a password that is different from the current one", code="SAME_PASSWORD")
    user.password_hash = hash_password(body.new_password)
    user.must_change_password = False
    db.commit()
    if not get_settings().auth_jwks_url:
        _set_session_cookie(response, *local.issue_token(user))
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
