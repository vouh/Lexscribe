"""Sign in with Google (OAuth 2.0 code flow with PKCE).

Google only proves who someone is. The account, its approval and its role always come from our database, and
staff still enter the emailed code. The browser returns to /login/google on the site, which hands the code to the API.
"""

import base64
import hashlib
import logging
import secrets
from datetime import UTC, datetime, timedelta
from urllib.parse import urlencode

import httpx
import jwt
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.errors import DomainError
from app.models import User
from app.repositories import users as users_repo
from app.security.auth import local

log = logging.getLogger(__name__)

AUTHORIZE_URL = "https://accounts.google.com/o/oauth2/v2/auth"
TOKEN_URL = "https://oauth2.googleapis.com/token"
ISSUERS = {"https://accounts.google.com", "accounts.google.com"}
MINUTES = 10


class GoogleSignInFailed(DomainError):
    status_code = 401


def available() -> bool:
    s = get_settings()
    return bool(s.google_oauth_client_id and s.google_oauth_client_secret and s.session_secret and not s.auth_jwks_url)


def _redirect_uri() -> str:
    return get_settings().app_base_url.rstrip("/") + "/login/google"


def _sign(purpose: str, **claims) -> str:
    """A short-lived note to ourselves, kept in a cookie. It has no `sub`, so it can never pass as a session."""
    expires = datetime.now(UTC) + timedelta(minutes=MINUTES)
    return jwt.encode({**claims, "purpose": purpose, "exp": expires}, local.require_enabled(), algorithm="HS256")


def _read(purpose: str, token: str | None) -> dict:
    try:
        claims = jwt.decode(token or "", local.require_enabled(), algorithms=["HS256"], options={"require": ["exp"]})
    except jwt.PyJWTError as exc:
        raise GoogleSignInFailed("That took too long. Start the Google sign-in again.", code="GOOGLE_EXPIRED") from exc
    if claims.get("purpose") != purpose:
        raise GoogleSignInFailed("Start the Google sign-in again.", code="GOOGLE_EXPIRED")
    return claims


def start() -> tuple[str, str]:
    """(Google's sign-in page, the note to keep in this browser until it comes back)."""
    if not available():
        raise local.LocalLoginUnavailable("Google sign-in is not set up", code="GOOGLE_NOT_CONFIGURED")
    state, nonce, verifier = (secrets.token_urlsafe(32) for _ in range(3))
    challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).rstrip(b"=").decode()
    query = {
        "client_id": get_settings().google_oauth_client_id,
        "redirect_uri": _redirect_uri(),
        "response_type": "code",
        "scope": "openid email profile",
        "state": state,
        "nonce": nonce,
        "code_challenge": challenge,
        "code_challenge_method": "S256",
        "prompt": "select_account",
    }
    return f"{AUTHORIZE_URL}?{urlencode(query)}", _sign("google_start", state=state, nonce=nonce, verifier=verifier)


def _exchange(code: str, verifier: str) -> dict:
    """The person's details, straight from Google.

    The ID token arrives over HTTPS from Google itself, so the connection proves its origin (OpenID Connect Core
    3.1.3.7, step 6). Never accept an ID token that a browser sent.
    """
    s = get_settings()
    form = {
        "client_id": s.google_oauth_client_id,
        "client_secret": s.google_oauth_client_secret,
        "code": code,
        "code_verifier": verifier,
        "grant_type": "authorization_code",
        "redirect_uri": _redirect_uri(),
    }
    try:
        response = httpx.post(TOKEN_URL, data=form, timeout=httpx.Timeout(10, connect=5))
        if response.status_code != 200:
            log.warning("Google refused the sign-in code with status %s", response.status_code)
            raise GoogleSignInFailed("Google did not accept that sign-in. Try again.", code="GOOGLE_REFUSED")
        return jwt.decode(response.json()["id_token"], options={"verify_signature": False})
    except (httpx.HTTPError, ValueError, KeyError, TypeError, jwt.PyJWTError) as exc:
        log.warning("Google sign-in failed: %s", type(exc).__name__)
        raise GoogleSignInFailed("We couldn't reach Google. Try again shortly.", code="GOOGLE_UNREACHABLE") from exc


def identity(code: str, state: str, kept: str | None) -> dict:
    note = _read("google_start", kept)
    if not secrets.compare_digest(note["state"].encode(), state.encode()):
        raise GoogleSignInFailed("Start the Google sign-in again.", code="GOOGLE_EXPIRED")
    claims = _exchange(code, note["verifier"])
    good = (
        claims.get("iss") in ISSUERS
        and claims.get("aud") == get_settings().google_oauth_client_id
        and claims.get("nonce") == note["nonce"]
        and isinstance(claims.get("exp"), int | float)
        and claims["exp"] > datetime.now(UTC).timestamp()
        and claims.get("sub")
        and claims.get("email")
    )
    if not good:
        raise GoogleSignInFailed("Google did not accept that sign-in. Try again.", code="GOOGLE_REFUSED")
    if claims.get("email_verified") is not True:
        raise GoogleSignInFailed("Confirm your email address with Google first.", code="GOOGLE_EMAIL_UNVERIFIED")
    email = str(claims["email"]).strip().lower()
    # Google runs these mailboxes. For any other address it only checked ownership once, perhaps years ago.
    runs_mailbox = email.endswith("@gmail.com") or bool(claims.get("hd"))
    return {"id": str(claims["sub"]), "email": email, "name": str(claims.get("name") or ""), "trusted": runs_mailbox}


def find_account(db: Session, person: dict) -> User | None:
    user = users_repo.by_email(db, person["email"])
    if user is None:
        return None
    if user.google_id and user.google_id != person["id"]:
        raise GoogleSignInFailed(
            "This account is connected to a different Google account. Sign in with your password.", code="GOOGLE_MISMATCH"
        )
    local.check_status(user)
    return user


def needs_code(user: User, person: dict) -> bool:
    """Staff always enter the emailed code. So does anyone connecting an address that Google does not run."""
    return local.code_required(user) or (user.google_id is None and not person["trusted"])


def hold(user: User, person: dict) -> str:
    return _sign("google_code", user=str(user.id), email=user.email, google=person["id"])


def held(db: Session, kept: str | None) -> tuple[User, str]:
    """The account waiting for its emailed code, checked again because minutes may have passed."""
    note = _read("google_code", kept)
    user = find_account(db, {"email": note["email"], "id": note["google"]})
    if user is None or str(user.id) != note["user"]:
        raise GoogleSignInFailed("Start the Google sign-in again.", code="GOOGLE_EXPIRED")
    return user, note["google"]


def connect(db: Session, user: User, google_id: str) -> None:
    if user.google_id != google_id:
        user.google_id = google_id
        db.commit()
