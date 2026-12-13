"""Email OTP challenges via Redis + Resend (login MFA / sensitive actions)."""

from __future__ import annotations

import hashlib
import logging
import secrets

import redis

from app.core.adapters.email import send_email
from app.core.config import get_settings
from app.services.notifications import render_otp_html, render_otp_text

logger = logging.getLogger(__name__)

OTP_TTL = 600
RESEND_LIMIT = 5
RESEND_WINDOW = 3600


def _redis() -> redis.Redis:
    return redis.from_url(get_settings().redis_url, decode_responses=True)


def _code_hash(code: str) -> str:
    pepper = get_settings().otp_pepper or get_settings().jwt_secret or "lexscribe-dev"
    return hashlib.sha256(f"{pepper}:{code}".encode()).hexdigest()


def issue_otp(*, email: str, scope: str, display_name: str = "", purpose: str = "Verification code") -> dict:
    r = _redis()
    resend_key = f"ls:otp-resend:{scope}:{email.lower()}"
    used = int(r.get(resend_key) or 0)
    if used >= RESEND_LIMIT:
        return {"ok": False, "error": "Too many codes requested. Try again later.", "resends_remaining": 0}

    code = f"{secrets.randbelow(1_000_000):06d}"
    r.setex(f"ls:otp:{scope}:{email.lower()}", OTP_TTL, _code_hash(code))
    pipe = r.pipeline()
    pipe.incr(resend_key)
    pipe.expire(resend_key, RESEND_WINDOW)
    pipe.execute()
    remaining = max(0, RESEND_LIMIT - used - 1)

    send_email(
        to_email=email,
        subject=f"LexScribe · {purpose}",
        html=render_otp_html(name=display_name, code=code, purpose=purpose),
        text=render_otp_text(name=display_name, code=code, purpose=purpose),
        template="otp",
    )
    return {"ok": True, "resends_remaining": remaining}


def verify_otp(*, email: str, scope: str, code: str) -> bool:
    r = _redis()
    key = f"ls:otp:{scope}:{email.lower()}"
    expected = r.get(key)
    if not expected or expected != _code_hash(code.strip()):
        return False
    r.delete(key)
    return True
