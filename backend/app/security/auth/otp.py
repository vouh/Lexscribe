"""Email OTP challenges via Redis + Resend (sign-up email verification, login MFA, sensitive actions).

Development fallbacks: when Redis is unreachable, codes live in this process's memory; when the email
cannot be sent, the code is written to the server log so local sign-up still works. Production needs both.
"""

from __future__ import annotations

import hashlib
import logging
import secrets
import time

import redis

from app.core.adapters.email import send_email
from app.core.config import get_settings
from app.services.notifications import render_otp_html, render_otp_text

logger = logging.getLogger(__name__)

OTP_TTL = 600
RESEND_LIMIT = 5
RESEND_WINDOW = 3600
MAX_ATTEMPTS = 5


class _MemoryStore:
    """Tiny Redis stand-in (get/setex/incr/expire/delete) for local development only."""

    def __init__(self) -> None:
        self._data: dict[str, tuple[str, float]] = {}

    def _live(self, key: str) -> str | None:
        item = self._data.get(key)
        if item is None or item[1] < time.time():
            self._data.pop(key, None)
            return None
        return item[0]

    def get(self, key: str) -> str | None:
        return self._live(key)

    def setex(self, key: str, ttl: int, value: str) -> None:
        self._data[key] = (value, time.time() + ttl)

    def incr_with_ttl(self, key: str, ttl: int) -> None:
        current = int(self._live(key) or 0)
        expiry = self._data[key][1] if key in self._data else time.time() + ttl
        self._data[key] = (str(current + 1), expiry)

    def delete(self, key: str) -> None:
        self._data.pop(key, None)


_memory = _MemoryStore()


class _RedisStore:
    def __init__(self, client: redis.Redis) -> None:
        self._r = client

    def get(self, key: str) -> str | None:
        return self._r.get(key)

    def setex(self, key: str, ttl: int, value: str) -> None:
        self._r.setex(key, ttl, value)

    def incr_with_ttl(self, key: str, ttl: int) -> None:
        pipe = self._r.pipeline()
        pipe.incr(key)
        pipe.expire(key, ttl)
        pipe.execute()

    def delete(self, key: str) -> None:
        self._r.delete(key)


def _store() -> _RedisStore | _MemoryStore:
    settings = get_settings()
    client = redis.from_url(settings.redis_url, decode_responses=True, socket_connect_timeout=1)
    try:
        client.ping()
        return _RedisStore(client)
    except redis.RedisError:
        if settings.environment == "development":
            logger.warning("Redis unavailable; using in-memory OTP store (development only)")
            return _memory
        raise


def _code_hash(code: str) -> str:
    pepper = get_settings().otp_pepper or get_settings().jwt_secret or "lexscribe-dev"
    return hashlib.sha256(f"{pepper}:{code}".encode()).hexdigest()


def issue_otp(*, email: str, scope: str, display_name: str = "", purpose: str = "Verification code") -> dict:
    store = _store()
    resend_key = f"ls:otp-resend:{scope}:{email.lower()}"
    used = int(store.get(resend_key) or 0)
    if used >= RESEND_LIMIT:
        return {"ok": False, "error": "Too many codes requested. Try again later.", "resends_remaining": 0}

    code = f"{secrets.randbelow(1_000_000):06d}"
    store.setex(f"ls:otp:{scope}:{email.lower()}", OTP_TTL, _code_hash(code))
    store.delete(f"ls:otp-tries:{scope}:{email.lower()}")
    store.incr_with_ttl(resend_key, RESEND_WINDOW)
    remaining = max(0, RESEND_LIMIT - used - 1)

    result = send_email(
        to_email=email,
        subject=f"LexScribe · {purpose}",
        html=render_otp_html(name=display_name, code=code, purpose=purpose),
        text=render_otp_text(name=display_name, code=code, purpose=purpose),
        template="otp",
    )
    if result.get("status") != "sent":
        if get_settings().environment == "development":
            logger.warning("DEV ONLY: email not sent (%s). %s code for %s is %s", result.get("error"), scope, email, code)
        else:
            return {"ok": False, "error": "We could not send the code. Try again shortly.", "resends_remaining": remaining}
    return {"ok": True, "resends_remaining": remaining}


def verify_otp(*, email: str, scope: str, code: str) -> bool:
    store = _store()
    key = f"ls:otp:{scope}:{email.lower()}"
    expected = store.get(key)
    if not expected:
        return False
    if not secrets.compare_digest(expected, _code_hash(code.strip())):
        # Six digits are guessable: a code dies after a few wrong tries.
        tries = f"ls:otp-tries:{scope}:{email.lower()}"
        store.incr_with_ttl(tries, OTP_TTL)
        if int(store.get(tries) or 0) >= MAX_ATTEMPTS:
            store.delete(key)
        return False
    store.delete(key)
    store.delete(f"ls:otp-resend:{scope}:{email.lower()}")
    return True
