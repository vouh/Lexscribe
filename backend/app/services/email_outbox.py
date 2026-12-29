"""Persist email before commit; a worker retries it after provider or broker outages."""

import logging
import uuid
from datetime import UTC, datetime, timedelta

from sqlalchemy import event, select
from sqlalchemy.orm import Session

from app.core.adapters.email import send_email
from app.core.config import get_settings
from app.models.support import EmailOutbox

logger = logging.getLogger(__name__)


def enqueue(db: Session, *, to: str, title: str, body: str, href: str, kind: str, name="team", **extra):
    db.add(EmailOutbox(payload={"to": to, "name": name, "title": title, "body": body,
                                "href": href, "kind": kind, **extra}, next_attempt_at=datetime.now(UTC)))
    db.info["email_outbox_pending"] = True


def flush(db: Session) -> int:
    if not get_settings().resend_api_key:
        return 0
    from app.models import Order
    from app.models.production import DeliveryVersion
    from app.services import final_copy
    from app.services.notify import render_email

    now = datetime.now(UTC)
    rows = db.scalars(select(EmailOutbox).where(
        EmailOutbox.sent_at.is_(None), EmailOutbox.next_attempt_at <= now,
    ).order_by(EmailOutbox.next_attempt_at).limit(50).with_for_update(skip_locked=True)).all()
    sent = 0
    for row in rows:
        payload, version, more = row.payload, None, {}
        if payload.get("invoice_id"):
            from app.services import invoices

            payload = invoices.email_payload(db, uuid.UUID(payload["invoice_id"]))
            if payload is None:
                db.delete(row)
                continue
            more = {"attachments": invoices.email_file(db, uuid.UUID(payload["invoice_id"]))}
        if payload.get("delivery_id"):
            # A final copy is read when it is sent, and only if the client may still open it.
            version = db.get(DeliveryVersion, uuid.UUID(payload["delivery_id"]))
            order = db.get(Order, version.order_id) if version else None
            if order is None or final_copy.ready(db, order) is None:
                db.delete(row)
                continue
            files = final_copy.email_files(db, version, order)
            if files:
                more = {"attachments": files}
            else:
                payload = {**payload, "body": "Your final copy is too large to attach. Open your account to download it."}
        html, text = render_email(payload)
        result = send_email(to_email=payload["to"], subject=payload["title"],
                            html=html, text=text, template=payload["kind"], **more)
        row.attempts += 1
        if result["status"] == "sent":
            row.sent_at, row.last_error = now, None
            if version:
                version.emailed_at = now
            sent += 1
        else:
            # Store a generic status, never provider exceptions that may contain message content.
            row.last_error = "Email provider unavailable or recipient rejected"
            row.next_attempt_at = now + timedelta(seconds=min(3600, 30 * 2 ** min(row.attempts, 7)))
    db.commit()
    return sent


@event.listens_for(Session, "after_commit")
def kick(session: Session):
    if not session.info.pop("email_outbox_pending", False) or not get_settings().resend_api_key:
        return
    try:
        from app.workers.notifications import flush_email_outbox
        flush_email_outbox.apply_async(retry=False)
    except Exception:  # noqa: BLE001 -- a broker outage must not fail an already committed message
        logger.warning("Notification queue unavailable; saved emails will retry on the next scheduled run")


@event.listens_for(Session, "after_rollback")
def clear_pending(session: Session):
    session.info.pop("email_outbox_pending", None)
