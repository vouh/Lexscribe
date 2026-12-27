"""Email provider adapter (Core 1 adapters): Resend transactional email (SDD §18).

Message content is built in app/services/notifications.py; this module only delivers it.
"""

from __future__ import annotations

import logging
import re
from typing import Any

import resend

from app.core.config import get_settings

logger = logging.getLogger(__name__)

_EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
_BLOCKED = frozenset({"example.com", "example.org", "example.net", "test.com", "invalid", "localhost"})


def is_valid_email(addr: str) -> bool:
    return bool(_EMAIL_RE.match((addr or "").strip()))


def send_email(*, to_email: str, subject: str, html: str, text: str | None = None, template: str = "generic", attachments: list[dict] | None = None) -> dict[str, Any]:
    """Send one email via Resend. Returns {status, id?, error?}."""
    addr = (to_email or "").strip().lower()
    if not is_valid_email(addr):
        return {"status": "failed", "error": "Invalid email address"}
    domain = addr.rsplit("@", 1)[-1]
    if domain in _BLOCKED or domain.endswith(".example"):
        return {"status": "failed", "error": f"Cannot send to @{domain}"}

    settings = get_settings()
    if not settings.resend_api_key:
        logger.warning("Resend skipped (no RESEND_API_KEY): template=%s to=%s", template, addr)
        return {"status": "skipped", "error": "RESEND_API_KEY not configured"}

    resend.api_key = settings.resend_api_key
    from_addr = settings.resend_from_email or "LexScribe <noreply@lexscribe.local>"
    try:
        payload: dict[str, Any] = {
            "from": from_addr,
            "to": [addr],
            "subject": subject,
            "html": html,
        }
        if text:
            payload["text"] = text
        if attachments:
            payload["attachments"] = attachments
        result = resend.Emails.send(payload)
        msg_id = result.get("id") if isinstance(result, dict) else getattr(result, "id", None)
        logger.info("Resend sent template=%s to=%s id=%s", template, addr, msg_id)
        return {"status": "sent", "id": msg_id}
    except Exception as exc:  # noqa: BLE001 — surface to caller/log
        logger.exception("Resend failed template=%s to=%s", template, addr)
        return {"status": "failed", "error": str(exc)}
