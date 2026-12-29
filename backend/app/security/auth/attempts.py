"""Stops password guessing: a few wrong tries, then a wait.

The tightest limit is for one address on one account, so a stranger cannot easily lock the real owner out.
The wider limits catch someone who spreads the guesses over many addresses or many accounts.
"""

import hashlib
import logging

import redis

from app.core.errors import DomainError
from app.security.auth import otp

log = logging.getLogger(__name__)

WINDOW = 15 * 60
PER_ACCOUNT_AND_ADDRESS, PER_ACCOUNT, PER_ADDRESS = 5, 30, 100


class TooManyAttempts(DomainError):
    status_code = 429


def _store():
    try:
        return otp._store()
    except redis.RedisError:
        from app.core.config import get_settings
        if not get_settings().is_local:
            from app.security.auth.local import LocalLoginUnavailable
            raise LocalLoginUnavailable("Sign-in protection is temporarily unavailable. Try again shortly.", code="AUTH_LIMITS_UNAVAILABLE")
        log.warning("Redis unavailable; counting sign-in attempts in this process only")
        return otp._memory


def _limits(email: str, address: str) -> list[tuple[str, int]]:
    def key(*parts: str) -> str:
        return "ls:login-tries:" + hashlib.sha256("|".join(parts).encode()).hexdigest()

    email = email.strip().lower()
    return [
        (key("both", email, address), PER_ACCOUNT_AND_ADDRESS),
        (key("account", email), PER_ACCOUNT),
        (key("address", address), PER_ADDRESS),
    ]


def _refuse() -> None:
    raise TooManyAttempts(
        "Too many sign-in attempts. Wait 15 minutes, or reset your password.", code="TOO_MANY_ATTEMPTS"
    )


def start(email: str, address: str) -> None:
    """Count this try before the password is checked, so many tries sent at once cannot slip through."""
    store, limits = _store(), _limits(email, address)
    if any(int(store.get(key) or 0) >= most for key, most in limits):
        _refuse()  # Not counted, so waiting always ends.
    for key, _ in limits:
        store.incr_with_ttl(key, WINDOW)
    if any(int(store.get(key) or 0) > most for key, most in limits):
        _refuse()


def succeeded(email: str, address: str) -> None:
    """The password was right. The count for the address stays, or one good account could hide many guesses."""
    store = _store()
    for key, _ in _limits(email, address)[:2]:
        store.delete(key)


def rate(scope: str, identity: str, *, limit=10, seconds=900):
    key="ls:request-limit:"+hashlib.sha256(f"{scope}:{identity.lower()}".encode()).hexdigest()
    store=_store()
    store.incr_with_ttl(key,seconds)
    if int(store.get(key) or 0)>limit:
        raise TooManyAttempts("Too many requests. Try again later.",code="TOO_MANY_REQUESTS")
