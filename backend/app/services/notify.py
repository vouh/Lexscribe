"""Workflow notifications: who hears about which event, in the dashboard bell and by email.

Every state change already writes an audit row, so audit.record() calls on_audit() and the rows are added
to the same transaction: a rolled-back action never notifies anyone. Emails leave after the commit and carry
only the order reference, never matter names or transcript content. The one exception is the final copy,
which services/final_copy.py emails to the client once they are allowed to open it.
"""

import logging
import re
import uuid
from datetime import UTC, datetime, timedelta
from html import escape

from sqlalchemy import and_, event, not_, or_, select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.errors import NotFound
from app.models import Assignment, Notification, OperationalSetting, Order, User
from app.models.enums import ADMIN_ROLES, AssignmentStatus, OrderStatus, UserStatus
from app.models.production import Quote, RevisionRequest
from app.services import access

logger = logging.getLogger(__name__)
SETTING_KEY = "notification_templates"
_PENDING = "pending_notification_emails"

# kind: (audience, title, body, email by default). Placeholders: {reference}, {detail}.
DEFAULTS: dict[str, tuple[str, str, str, bool]] = {
    "operational_alert": ("Admin", "Operations needs attention", "{detail}", True),
    "support_message": ("Admin", "New support message", "Open Support to read and reply.", False),
    "support_reply": ("Client and expert", "Support replied", "You have a new reply in Support.", False),
    "order_new": ("Admin", "New order {reference}", "A client submitted a new order for intake review.", True),
    "payment_received_admin": ("Admin", "Payment confirmed for {reference}", "The order can move to intake approval.", False),
    "payment_failed": ("Admin", "Payment refused for {reference}", "No money was taken. Reason: {detail}", True),
    "payment_refunded": ("Admin", "Refund recorded for {reference}", "Stripe returned {detail} to the client.", False),
    "payment_problem": ("Admin", "Check a payment for {reference}", "Stripe took a payment that does not match the current invoice. Check it in Stripe. {detail}", True),
    "claim_requested": ("Admin", "Task claim on {reference}", "An expert asked to take an open task.", False),
    "task_declined": ("Admin", "Task declined on {reference}", "Reassign the task. Reason: {detail}", True),
    "transcript_submitted": ("Admin", "Transcript submitted for {reference}", "Assign or confirm a proofreader.", False),
    "ready_for_release": ("Admin", "{reference} is ready for release", "The review passed and needs final approval.", True),
    "redaction_requested": ("Admin", "Redaction approval needed on {reference}", "Record the authorized party's decision.", True),
    "revision_requested": ("Admin", "Revision requested on {reference}", "The client asked for a correction.", True),
    "contact_message": ("Admin", "New enquiry", "Topic: {detail}", True),
    "account_pending": ("Admin", "New account awaiting approval", "Requested role: {detail}", False),
    "task_overdue_admin": ("Admin", "Task overdue on {reference}", "The {detail} task passed its deadline.", True),
    "quote_ready": ("Client", "Your quote for {reference} is ready", "Review and accept it before it expires.", True),
    "invoice_ready": ("Client", "{reference}", "Your invoice is available in your account.", False),
    "quote_expiring": ("Client", "Your quote for {reference} expires soon", "Accept it to keep the quoted price.", True),
    "payment_received": ("Client", "Payment received for {reference}", "Thank you. Your receipt is in your account.", True),
    "order_in_production": ("Client", "{reference} is in production", "Your order was approved and is being prepared.", True),
    "delivery_ready": ("Client", "Your transcript for {reference} is ready", "Sign in to download the approved files.", True),
    "payment_due": ("Client", "Your transcript for {reference} is complete", "Pay the remaining invoice to open and download it.", True),
    "order_stage": ("Client", "{reference}: {detail}", "Your order moved to a new stage. Open it to see the progress.", False),
    "revision_decided": ("Client", "Update on your revision for {reference}", "Your revision request was {detail}.", True),
    "upload_rejected": ("Client", "A file on {reference} was rejected", "It did not pass our security scan. Upload a clean copy.", True),
    "account_approved": ("Client and expert", "Your account is approved", "You can now sign in to LexScribe Solutions.", True),
    "task_offered": ("Expert", "New task: {reference}", "A task was assigned to you. Open it to start.", True),
    "task_withdrawn": ("Expert", "No longer assigned to you: {reference}", "An admin moved this task. Check Tasks for other open work.", True),
    "task_updated": ("Expert", "Task updated: {reference}", "An admin changed this task. {detail}", False),
    "task_paused": ("Expert", "Task on hold: {reference}", "An admin took this task off your list for now. Your saved work is kept.", False),
    "task_resumed": ("Expert", "Task back on your list: {reference}", "You can carry on with this task.", False),
    "claim_approved": ("Expert", "Claim approved: {reference}", "You can start the task now.", True),
    "claim_rejected": ("Expert", "Claim not approved: {reference}", "This task went to someone else or is still under review. Check Tasks for other open work.", False),
    "review_passed": ("Expert", "Review passed: {reference}", "Your transcript passed quality review.", False),
    "document_submitted": ("Admin", "Finished document for {reference}", "Check it, then approve and send it to the client.", True),
    "task_reopened": ("Expert", "Correction requested: {reference}", "The client asked for a change. Open the task to see it.", True),
    "rework_required": ("Expert", "Changes needed: {reference}", "Open the task to see the review notes.", True),
    "task_due_soon": ("Expert", "Due soon: {reference}", "Your {detail} task is due within 24 hours.", True),
    "task_overdue": ("Expert", "Overdue: {reference}", "Your {detail} task passed its deadline.", True),
    "wallet_credited": ("Expert", "Earnings credited", "{detail} was added to your wallet.", True),
    "issue_updated": ("Client and expert", "Your issue was updated", "Its status is now {detail}. Open Issues to see it.", True),
    "handover_received": ("Expert", "You have a shift handover", "Open Issues to read and acknowledge it.", True),
    "qualification_reviewed": ("Expert", "Your qualifications were reviewed", "Status: {detail}", True),
}  # fmt: skip


def for_dashboard(audience: str):
    """Rows for one dashboard. A person who is both admin and worker keeps the two apart.

    The page a notification opens says whose it is. Without one, its kind does.
    """
    in_dashboard = {name: Notification.href.like(f"/{name}/%") for name in ("admin", "client", "worker")}
    called = "expert" if audience == "worker" else audience  # The name used in DEFAULTS.
    kinds = [kind for kind, (who, *_) in DEFAULTS.items() if called in who.lower()]
    no_page = or_(Notification.href.is_(None), not_(or_(*in_dashboard.values())))
    return or_(in_dashboard[audience], and_(no_page, or_(Notification.kind.in_(kinds), Notification.kind.not_in(DEFAULTS))))


def templates(db: Session) -> list[dict]:
    saved = _overrides(db)
    return [
        {
            "kind": kind,
            "audience": audience,
            "title": saved.get(kind, {}).get("title", title),
            "body": saved.get(kind, {}).get("body", body),
            "email": saved.get(kind, {}).get("email", email),
            "customized": kind in saved,
        }
        for kind, (audience, title, body, email) in DEFAULTS.items()
    ]


def _overrides(db: Session) -> dict:
    setting = db.get(OperationalSetting, SETTING_KEY)
    return dict(setting.value) if setting and setting.value else {}


def save_template(db: Session, admin: User, kind: str, value: dict | None) -> list[dict]:
    """Store an admin's wording, or restore the default when value is None."""
    from app import audit

    if kind not in DEFAULTS:
        raise NotFound("Unknown notification")
    saved = _overrides(db)
    if value is None:
        saved.pop(kind, None)
    else:
        saved[kind] = value
    setting = db.get(OperationalSetting, SETTING_KEY)
    if setting is None:
        db.add(OperationalSetting(key=SETTING_KEY, value=saved, updated_by=admin.id))
    else:
        setting.value, setting.updated_by = saved, admin.id
    audit.record(
        db,
        actor_id=admin.id,
        action="notification.template_updated",
        entity_type="operational_setting",
        entity_id=SETTING_KEY,
        meta={"kind": kind, "restored_default": value is None},
    )
    db.commit()
    return templates(db)


def _fill(text: str, values: dict[str, str]) -> str:
    # Unknown placeholders stay as typed, so a template mistake can never block a workflow action.
    return re.sub(r"\{(\w+)\}", lambda m: values.get(m[1], m[0]), text)


# Staff hear about the parts of the dashboard their role lets them open.
_ADMIN_NEEDS: dict[str, tuple[str, ...]] = {
    "operational_alert": ("issues.view", "settings.view"),
    "support_message": ("support.view",),
    "order_new": ("orders.view",),
    "payment_received_admin": access.PRICES,
    "payment_failed": access.PRICES,
    "payment_refunded": access.PRICES,
    "payment_problem": access.PRICES,
    "claim_requested": ("tasks.view",),
    "task_declined": ("tasks.view",),
    "transcript_submitted": ("tasks.view",),
    "task_overdue_admin": ("tasks.view",),
    "ready_for_release": ("tasks.view", "qa.view"),
    "document_submitted": ("tasks.view", "qa.view"),
    "redaction_requested": ("tasks.view", "qa.view"),
    "revision_requested": ("orders.view", "qa.view"),
    "contact_message": ("enquiries.view",),
    "account_pending": ("users.view",),
}


def admins(db: Session, kind: str) -> list[User]:
    staff = db.scalars(select(User).where(User.role.in_(ADMIN_ROLES), User.status == UserStatus.ACTIVE))
    return [user for user in staff if access.can(db, user, *_ADMIN_NEEDS[kind])]


def send(db: Session, users, kind: str, *, reference="", detail="", href=None, actor_id=None, dedupe=None, forward=True, mail=True) -> None:
    """Add one notification per active recipient to the caller's transaction."""
    _, title, body, email = DEFAULTS[kind]
    custom = _overrides(db).get(kind, {})
    values = {"reference": reference, "detail": detail}
    title = _fill(custom.get("title", title), values)[:200]
    body = _fill(custom.get("body", body), values)
    admin_notified = False
    emailed = set()
    for user in users:
        if user is None or user.status != UserStatus.ACTIVE or user.id == actor_id:
            continue
        if dedupe and db.scalar(
            select(Notification.id).where(Notification.user_id == user.id, Notification.dedupe_key == dedupe)
        ):
            continue
        db.add(Notification(user_id=user.id, kind=kind, title=title, body=body, href=href, dedupe_key=dedupe))
        admin_notified = admin_notified or user.role in ADMIN_ROLES
        if mail and custom.get("email", email):
            emailed.add(user.email.lower())
            db.info.setdefault(_PENDING, []).append(
                {"to": user.email, "name": user.full_name, "title": title, "body": body, "href": href, "kind": kind}
            )
    if forward and admin_notified:
        from app.services.email_outbox import enqueue

        setting = db.get(OperationalSetting, "notification_forwarding_emails")
        for address in (setting.value if setting else []):
            if address.lower() not in emailed:
                enqueue(db, to=address, title=title, body=body, href=href or "/admin/notification-inbox", kind=kind)


def on_audit(db: Session, *, action: str, entity_id: str, actor_id, meta: dict) -> None:
    handler = _HANDLERS.get(action)
    if handler:
        handler(db, uuid.UUID(str(entity_id)), actor_id, meta)


def _client(db, order, kind, actor, detail="", href=None):
    from app.services.intake import company_owned

    if company_owned(db, order):
        return
    send(db, [db.get(User, order.client_id)], kind, reference=order.reference, detail=detail,
         href=href or f"/client/orders/{order.id}", actor_id=actor)  # fmt: skip


def _final_copy(db, order, actor):
    """Tell the client it is ready. The email that carries the files replaces the plain one."""
    from app.services import final_copy, intake

    if intake.company_owned(db, order):
        return

    db.flush()
    if final_copy.ready(db, order) is None:
        return  # Switched off for this client, so there is nothing to open yet.
    sent = final_copy.queue_email(db, order)
    send(db, [db.get(User, order.client_id)], "delivery_ready", reference=order.reference,
         href=f"/client/transcripts/{order.id}", actor_id=actor, mail=not sent)  # fmt: skip


def _admins(db, order, kind, actor, detail="", href=None):
    send(db, admins(db, kind), kind, reference=order.reference, detail=detail,
         href=href or f"/admin/orders/{order.id}", actor_id=actor)  # fmt: skip


def _worker(db, task, kind, actor, worker_id=None, detail=""):
    send(db, [db.get(User, worker_id or task.worker_id)] if (worker_id or task.worker_id) else [], kind,
         reference=task.order.reference, detail=detail, href=f"/worker/tasks/{task.id}" if task.published and task.worker_id == (worker_id or task.worker_id)
         else "/worker/tasks", actor_id=actor)  # fmt: skip


def _order_event(*steps):
    """steps: (audience function, kind)."""

    def handle(db, entity_id, actor, meta):
        order = db.get(Order, entity_id)
        if order:
            for audience, kind in steps:
                audience(db, order, kind, actor)

    return handle


def _task_event(audience, kind, href=None):
    def handle(db, entity_id, actor, meta):
        task = db.get(Assignment, entity_id)
        if task is None:
            return
        if audience is _worker:
            _worker(db, task, kind, actor)
        else:
            _admins(db, task.order, kind, actor, detail=str(meta.get("reason") or ""), href=href)

    return handle


def _on_released(db, entity_id, actor, meta):
    from app.services.stages import client_can_open, quote_for

    order = db.get(Order, entity_id)
    if order:
        quote = quote_for(db, order)
        db.flush()
        if quote is None or quote.payment_status == "paid" or client_can_open(db, order):
            _final_copy(db, order, actor)
        else:
            _client(db, order, "payment_due", actor)


def _on_download_changed(db, entity_id, actor, meta):
    order = db.get(Order, entity_id)
    if order and meta.get("opened"):
        _final_copy(db, order, actor)


def _on_stage(db, entity_id, actor, meta):
    order = db.get(Order, entity_id)
    if order is None:
        return
    if meta.get("stage") == "Finalised":
        _final_copy(db, order, actor)
    elif meta.get("stage") == "Awaiting payment" and meta.get("payment") not in {"none", "paid"}:
        _client(db, order, "payment_due", actor)
    else:
        _client(db, order, "order_stage", actor, detail=str(meta.get("stage", "")))


def _on_payment(db, entity_id, actor, meta):
    quote = db.get(Quote, entity_id)
    order = db.get(Order, quote.order_id) if quote else None
    if order:
        _client(db, order, "payment_received", actor)
        _admins(db, order, "payment_received_admin", actor)
        from app.services import final_copy

        db.flush()
        if quote.payment_status == "paid" and final_copy.ready(db, order):
            _final_copy(db, order, actor)


def _on_payment_notice(kind, key):
    def handle(db, entity_id, actor, meta):
        quote = db.get(Quote, entity_id)
        if quote:
            _admins(db, db.get(Order, quote.order_id), kind, actor, detail=str(meta.get(key) or ""))

    return handle


def _on_task_updated(db, entity_id, actor, meta):
    task = db.get(Assignment, entity_id)
    if task and meta.get("notice"):
        _worker(db, task, "task_updated", actor, detail=meta["notice"])


def _on_worker_removed(kind):
    """For a worker who does not hold the task (any more)."""

    def handle(db, entity_id, actor, meta):
        task = db.get(Assignment, entity_id)
        if task and meta.get("worker_id"):
            _worker(db, task, kind, actor, worker_id=uuid.UUID(meta["worker_id"]))

    return handle


def _on_review(db, entity_id, actor, meta):
    task = db.get(Assignment, entity_id)
    if task is None:
        return
    passed = meta.get("outcome") == "pass"
    _worker(db, task, "review_passed" if passed else "rework_required", actor)
    if passed:
        _admins(db, task.order, "ready_for_release", actor, href="/admin/tasks")


def _on_document_submitted(db, entity_id, actor, meta):
    task = db.get(Assignment, entity_id)
    if task:
        _admins(db, task.order, "document_submitted", actor, href=f"/admin/qa/{task.id}")


def _on_revision_decided(db, entity_id, actor, meta):
    revision = db.get(RevisionRequest, entity_id)
    if revision:
        _client(db, db.get(Order, revision.order_id), "revision_decided", actor,
                detail="approved" if meta.get("approved") else "not approved", href=f"/client/transcripts/{revision.order_id}")  # fmt: skip


def _on_scan(db, entity_id, actor, meta):
    from app.models import MediaFile

    media = db.get(MediaFile, entity_id)
    if media and meta.get("clean") is False:
        _client(db, db.get(Order, media.order_id), "upload_rejected", None)


def _on_credit(db, entity_id, actor, meta):
    from app.models import PayrollRecord

    record = db.get(PayrollRecord, entity_id)
    if record:
        send(db, [db.get(User, record.worker_id)], "wallet_credited",
             detail=f"{meta.get('currency')} {meta.get('amount')}", href="/worker/wallet", actor_id=actor)  # fmt: skip


def _on_qualification(db, entity_id, actor, meta):
    send(db, [db.get(User, entity_id)], "qualification_reviewed", detail=str(meta.get("verification_status")),
         href="/worker/profile", actor_id=actor)  # fmt: skip


def _on_approved(db, entity_id, actor, meta):
    send(db, [db.get(User, entity_id)], "account_approved", href="/login", actor_id=actor)


_HANDLERS = {
    "order.intake_created": _order_event((_admins, "order_new")),
    "quote.issued": _order_event((_client, "quote_ready")),
    "order.intake_approved": _order_event((_client, "order_in_production")),
    "delivery.pushed": _on_released,
    "order.stage_updated": _on_stage,
    "delivery.download_changed": _on_download_changed,
    "revision.requested": _order_event((_admins, "revision_requested")),
    "redaction.requested": _order_event((_admins, "redaction_requested")),
    "payment.confirmed": _on_payment,
    "payment.failed": _on_payment_notice("payment_failed", "reason"),
    "payment.refunded": _on_payment_notice("payment_refunded", "amount"),
    "payment.problem": _on_payment_notice("payment_problem", "reason"),
    "task.updated": _on_task_updated,
    "task.deleted": _on_worker_removed("task_withdrawn"),
    "task.published": _task_event(_worker, "task_offered"),
    "task.unpublished": _task_event(_worker, "task_paused"),
    "task.republished": _task_event(_worker, "task_resumed"),
    "task.claim_requested": _task_event(_admins, "claim_requested", href="/admin/tasks/claims"),
    "task.claim_approved": _task_event(_worker, "claim_approved"),
    "task.claim_rejected": _on_worker_removed("claim_rejected"),
    "task.withdrawn": _on_worker_removed("task_withdrawn"),
    "task.assigned": _task_event(_worker, "task_offered"),
    "assignment.declined": _task_event(_admins, "task_declined"),
    "transcript.submitted": _task_event(_admins, "transcript_submitted"),
    "proofreading.returned_for_rework": _task_event(_worker, "rework_required"),
    "task.returned": _task_event(_worker, "rework_required"),
    "document.submitted": _on_document_submitted,
    "task.reopened": _task_event(_worker, "task_reopened"),
    "qa.reviewed": _on_review,
    "revision.decided": _on_revision_decided,
    "media.scan_completed": _on_scan,
    "payroll.wallet_credited": _on_credit,
    "worker.qualification_reviewed": _on_qualification,
    "user.approved": _on_approved,
}


def run_reminders(db: Session, now: datetime | None = None) -> dict[str, int]:
    """Scheduled: deadline and quote-expiry reminders, each sent once."""
    now = now or datetime.now(UTC)
    soon = now + timedelta(hours=24)
    active = (AssignmentStatus.IN_PROGRESS, AssignmentStatus.RETURNED)
    tasks = list(db.scalars(select(Assignment).where(Assignment.status.in_(active), Assignment.published, Assignment.due_at <= soon)))
    for task in tasks:
        due = task.due_at if task.due_at.tzinfo else task.due_at.replace(tzinfo=UTC)
        overdue = due <= now
        # The deadline is part of the key, so moving it starts a fresh reminder.
        key = f"{'overdue' if overdue else 'due'}:{task.id}:{due.isoformat()}"
        send(db, [task.worker], "task_overdue" if overdue else "task_due_soon", reference=task.order.reference,
             detail=task.role.value, href=f"/worker/tasks/{task.id}", dedupe=key)  # fmt: skip
        if overdue:
            send(db, admins(db, "task_overdue_admin"), "task_overdue_admin", reference=task.order.reference, detail=task.role.value,
                 href=f"/admin/orders/{task.order_id}", dedupe=key)  # fmt: skip
    quotes = db.execute(
        select(Quote, Order)
        .join(Order, Order.id == Quote.order_id)
        .where(
            Quote.payment_status == "unpaid",
            Quote.accepted_at.is_(None),
            Quote.expires_at > now,
            Quote.expires_at <= now + timedelta(hours=6),
            Order.status.in_((OrderStatus.ORDER_RECEIVED, OrderStatus.INTAKE_REVIEW)),
        )
    ).all()
    from app.services.intake import latest_quote, reviewed_quote

    sent = 0
    for quote, order in quotes:
        if not reviewed_quote(quote) or latest_quote(db, order.id).id != quote.id:
            continue
        sent += 1
        send(db, [db.get(User, order.client_id)], "quote_expiring", reference=order.reference,
             href=f"/client/orders/{order.id}", dedupe=f"quote:{quote.id}")  # fmt: skip
    db.commit()
    from app.services import operational_alerts
    alerts = operational_alerts.run(db, now)
    db.commit()
    return {"tasks": len(tasks), "quotes": sent, "alerts": alerts}


def render_email(message: dict) -> tuple[str, str]:
    url = get_settings().app_base_url.rstrip("/") + (message["href"] or "/login")
    name, title, body = (escape(message[k]) for k in ("name", "title", "body"))
    html = f"""<!DOCTYPE html>
<html><body style="font-family:Mulish,system-ui,sans-serif;background:#FEFAF4;padding:32px;color:#1D224C">
  <div style="max-width:520px;margin:0 auto;background:#fff;border-radius:16px;padding:32px;border:1px solid #EADFD0">
    <p style="font-size:12px;letter-spacing:.2em;color:#B8432A;font-weight:700;text-transform:uppercase">LexScribe Solutions</p>
    <h1 style="font-family:Georgia,serif;font-size:24px;margin:8px 0 16px">{title}</h1>
    <p>Hi {name},</p><p>{body}</p>
    <p style="margin:28px 0"><a href="{escape(url)}" style="background:#F0A401;color:#1D224C;padding:12px 20px;border-radius:10px;text-decoration:none;font-weight:700">Open LexScribe</a></p>
  </div>
</body></html>"""
    return html, f"Hi {message['name']},\n\n{message['title']}\n{message['body']}\n\n{url}\n"


def dispatch(messages: list[dict]) -> None:
    """Queue emails. A broker outage is logged and never fails the action that already committed."""
    if not get_settings().resend_api_key:
        return
    from app.workers.notifications import send_notification_email

    for message in messages:
        try:
            send_notification_email.apply_async(args=[message], retry=False)
        except Exception:
            logger.exception("Could not queue %s email", message["kind"])
            return


@event.listens_for(Session, "after_commit")
def _after_commit(session: Session) -> None:
    messages = session.info.pop(_PENDING, None)
    if messages:
        dispatch(messages)


@event.listens_for(Session, "after_rollback")
def _after_rollback(session: Session) -> None:
    session.info.pop(_PENDING, None)
