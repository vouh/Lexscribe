"""Token validation for the identity provider (Cognito/Auth0).

The frontend sends the access token as `Authorization: Bearer <jwt>` or in the session cookie.
The token's `sub` maps to users.auth_provider_id; the role always comes from our database, never the token.
"""

from dataclasses import dataclass
from functools import lru_cache

import jwt
from fastapi import HTTPException, Request, status

from app.core.config import get_settings


@dataclass(frozen=True)
class TokenClaims:
    subject: str
    mfa: bool
    # Changes with the password, so older sessions stop working. None on tokens from an identity provider.
    password_mark: str | None = None


@lru_cache
def _jwks_client(url: str) -> jwt.PyJWKClient:
    return jwt.PyJWKClient(url)


def _unauthorized(detail: str) -> HTTPException:
    return HTTPException(status.HTTP_401_UNAUTHORIZED, detail, headers={"WWW-Authenticate": "Bearer"})


def extract_token(request: Request) -> str | None:
    header = request.headers.get("Authorization", "")
    if header.lower().startswith("bearer "):
        return header[7:].strip() or None
    return request.cookies.get(get_settings().session_cookie_name)


def decode_token(token: str) -> TokenClaims:
    settings = get_settings()
    options = {"require": ["exp", "sub"]}
    kwargs: dict = {}
    if settings.auth_audience:
        kwargs["audience"] = settings.auth_audience
    if settings.auth_issuer:
        kwargs["issuer"] = settings.auth_issuer

    try:
        if settings.auth_jwks_url:
            key = _jwks_client(settings.auth_jwks_url).get_signing_key_from_jwt(token).key
            claims = jwt.decode(token, key, algorithms=["RS256"], options=options, **kwargs)
        elif settings.session_secret:
            claims = jwt.decode(token, settings.session_secret, algorithms=["HS256"], options=options, **kwargs)
        else:
            raise _unauthorized("Authentication is not configured")
    except jwt.PyJWTError as exc:
        raise _unauthorized("Invalid or expired token") from exc

    # Cognito/Auth0 report the methods used in `amr`; "mfa" (or an OTP method) means MFA was completed.
    amr = claims.get("amr") or []
    mfa = bool({"mfa", "otp", "totp", "swk", "hwk"} & set(amr))
    return TokenClaims(subject=str(claims["sub"]), mfa=mfa, password_mark=claims.get("pwm"))


def authenticate(request: Request) -> TokenClaims:
    token = extract_token(request)
    if not token:
        raise _unauthorized("Not signed in")
    return decode_token(token)
