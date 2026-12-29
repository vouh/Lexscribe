"""Admin invoice creation and durable delivery, backed by canonical order quotes."""

import uuid
from datetime import UTC, datetime, timedelta
from types import SimpleNamespace

from sqlalchemy import func, or_, select

from app import audit
from app.core.adapters.email import is_valid_email
from app.core.config import get_settings
from app.core.errors import Conflict, DomainError, NotFound
from app.models import Order, User
from app.models.enums import OrderStatus, UserRole, UserStatus
from app.models.production import Quote
from app.models.support import EmailOutbox
from app.payments.terms import next_payment
from app.services import intake, notify, stages
from app.services.date_range import DateRange


def current(db, order):
    return db.get(Quote, order.accepted_quote_id) if order.accepted_quote_id else intake.latest_quote(db, order.id)


def number(order, quote):
    return f"INV-{order.reference}-{str(quote.id)[:8].upper()}"


def _aware(value):
    return value if value.tzinfo else value.replace(tzinfo=UTC)


def _delivery(db, quote_id):
    row = db.scalar(select(EmailOutbox).where(EmailOutbox.payload["invoice_id"].as_string() == str(quote_id))
                    .order_by(EmailOutbox.created_at.desc(), EmailOutbox.id.desc()).limit(1))
    return {"status": "sent" if row and row.sent_at else "queued" if row else "not_sent",
            "requested_at": row.created_at if row else None, "sent_at": row.sent_at if row else None}


def out(db, order, quote, client):
    if not intake.reviewed_quote(quote):
        raise Conflict("This order is awaiting a quote. Create an invoice first.")
    stage = stages.current(db, order, quote)
    return {"id": str(quote.id), "number": number(order, quote), "order_id": str(order.id),
            "reference": order.reference, "matter_name": order.matter_name,
            "client_id": str(client.id), "client_name": client.full_name, "client_email": client.email,
            "created_at": quote.created_at, "description": (quote.breakdown or {}).get("invoice", {}).get("description")
                or (quote.breakdown or {}).get("reason") or order.matter_name or "Transcription services",
            "quote": intake.quote_out(quote, next_payment(quote, stage)),
            "delivery": _delivery(db, quote.id),
            "expired": quote.payment_status == "unpaid" and _aware(quote.expires_at) <= datetime.now(UTC),
            "email_configured": bool(get_settings().resend_api_key)}


def get(db, quote_id):
    quote = db.get(Quote, quote_id)
    order = db.get(Order, quote.order_id) if quote else None
    if order is None:
        raise NotFound("Invoice not found")
    canonical = current(db, order)
    if canonical is None or canonical.id != quote.id:
        raise Conflict("This invoice was replaced. Open the current invoice for this order.")
    return out(db, order, quote, db.get(User, order.client_id))


def list_invoices(db, *, q="", status="all", offset=0, limit=50, **period):
    latest = select(Quote.id).where(Quote.order_id == Order.id).order_by(Quote.created_at.desc(), Quote.id.desc()).correlate(Order).limit(1).scalar_subquery()
    query = select(Order, Quote, User).join(Quote, Quote.id == func.coalesce(Order.accepted_quote_id, latest)).join(User, User.id == Order.client_id)
    # Automatic estimates are not issued invoices and quote_out intentionally hides them.
    # Filter before pagination so every returned row has usable billing details.
    query = query.where(or_(Quote.breakdown["reviewed"].as_boolean().is_(True),
                            Quote.payment_status.in_(["paid", "deposit_paid", "secured", "refunded"])))
    query = query.where(*DateRange(**period).conditions(Quote.created_at))
    if q.strip():
        term = f"%{q.strip()}%"
        query = query.where(or_(Order.reference.ilike(term), Order.matter_name.ilike(term), User.full_name.ilike(term), User.email.ilike(term)))
    if status != "all":
        query = query.where(Quote.payment_status == status)
    rows = db.execute(query.order_by(Quote.created_at.desc(), Quote.id.desc()).offset(offset).limit(limit + 1)).all()
    return {"items": [out(db, order, quote, client) for order, quote, client in rows[:limit]], "has_more": len(rows) > limit}


def options(db):
    clients = db.scalars(select(User).where(User.role.in_([UserRole.CLIENT, UserRole.SUPER_ADMIN]), User.status == UserStatus.ACTIVE).order_by(User.full_name)).all()
    orders = db.scalars(select(Order).where(Order.status.in_([OrderStatus.ORDER_RECEIVED, OrderStatus.INTAKE_REVIEW])).order_by(Order.created_at.desc())).all()
    candidates = []
    active_ids = {user.id for user in clients}
    for order in orders:
        if intake.company_owned(db, order):
            continue
        quote = current(db, order)
        if order.client_id not in active_ids or (quote and (quote.payment_status not in {"unpaid", "superseded", "refunded"} or quote.currency != "USD")):
            continue
        candidates.append({"id": str(order.id), "client_id": str(order.client_id), "reference": order.reference,
                           "matter_name": order.matter_name, "quote_id": str(quote.id) if quote else None,
                           "amount": str(quote.amount) if quote else "", "payment_plan": quote.payment_plan if quote else "split"})
    return {"clients": [{"id": str(user.id), "name": user.full_name, "email": user.email} for user in clients], "orders": candidates}


def create(db, admin, body):
    order = intake.owned_order(db, admin, body.order_id, lock=True, needs=("finance.edit",))
    client = db.get(User, body.client_id)
    if client is None or client.role not in {UserRole.CLIENT, UserRole.SUPER_ADMIN} or client.status != UserStatus.ACTIVE or order.client_id != client.id:
        raise DomainError("Choose the client who owns this order")
    quote = current(db, order)
    for previous in db.scalars(select(Quote).where(Quote.order_id == order.id)):
        saved = (previous.breakdown or {}).get("invoice", {})
        if saved.get("request_id") == str(body.request_id):
            if (previous.amount != body.amount or previous.payment_plan != body.payment_plan
                    or saved.get("description") != body.description or saved.get("valid_days") != body.valid_days
                    or quote is None or quote.id != previous.id):
                raise Conflict("Invoice request already used. Refresh before creating another invoice.")
            return out(db, order, previous, client)
    if (str(quote.id) if quote else None) != (str(body.current_quote_id) if body.current_quote_id else None):
        raise Conflict("This order's invoice changed. Refresh and review its current amount.")
    if quote and (quote.payment_status not in {"unpaid", "superseded", "refunded"} or quote.currency != "USD"):
        raise Conflict("A paid or secured invoice cannot be replaced here")
    # Use existing payment/session cancellation rules, but save invoice metadata in the same transaction.
    quote = intake.issue_quote(db, admin, order, SimpleNamespace(amount=body.amount, reason=body.description),
                               commit=False, audit_action="invoice.created")
    quote.expires_at = datetime.now(UTC) + timedelta(days=body.valid_days)
    quote.payment_plan = body.payment_plan
    quote.breakdown = {**quote.breakdown, "invoice": {"description": body.description, "request_id": str(body.request_id), "valid_days": body.valid_days}}
    db.commit()
    return out(db, order, quote, client)


def email_payload(db, quote_id):
    """Recheck queued mail before delivery so replaced/expired invoices are never requested for payment."""
    quote = db.get(Quote, quote_id)
    order = db.get(Order, quote.order_id) if quote else None
    canonical = current(db, order) if order else None
    if order is None or canonical is None or canonical.id != quote.id or not intake.reviewed_quote(quote) or quote.payment_status == "superseded":
        return None
    client = db.get(User, order.client_id)
    if client is None or client.status != UserStatus.ACTIVE:
        return None
    paid = quote.payment_status == "paid"
    if quote.payment_status == "unpaid" and _aware(quote.expires_at) <= datetime.now(UTC):
        return None
    label = "Payment receipt" if paid else "Invoice"
    description = (quote.breakdown or {}).get("invoice", {}).get("description") or (quote.breakdown or {}).get("reason") or order.matter_name
    terms = "Paid in full." if paid else "50% before work starts and 50% when the transcript is ready." if quote.payment_plan == "split" else "Full amount payable."
    return {"to": client.email, "name": client.full_name, "title": f"{label} {number(order, quote)}",
            "body": f"{description}\n\nOrder: {order.reference}\nTotal: {quote.currency} {quote.amount:.2f}\n{terms}\n\nOpen your account to view the invoice and available payment options.",
            "href": f"/client/invoices?order={order.id}", "kind": "invoice_ready", "invoice_id": str(quote.id)}


def send(db, admin, quote_id, request_id):
    quote = db.scalar(select(Quote).where(Quote.id == quote_id).with_for_update())
    if quote is None:
        raise NotFound("Invoice not found")
    payload = email_payload(db, quote_id)
    if payload is None:
        raise Conflict("Only a current, valid invoice or paid receipt can be sent")
    if not is_valid_email(payload["to"]):
        raise DomainError("The client's email address is invalid")
    outbox_id = uuid.uuid5(quote.id, str(request_id))
    existing = db.get(EmailOutbox, outbox_id)
    if existing is None:
        db.add(EmailOutbox(id=outbox_id, payload=payload, next_attempt_at=datetime.now(UTC)))
        db.info["email_outbox_pending"] = True
        client = db.get(User, db.get(Order, quote.order_id).client_id)
        notify.send(db, [client], "invoice_ready", reference=payload["title"], href=payload["href"],
                    dedupe=f"invoice:{outbox_id}", forward=False, mail=False)
        audit.record(db, actor_id=admin.id, action="invoice.email_queued", entity_type="quote", entity_id=quote.id,
                     meta={"outbox_id": str(outbox_id)})
        db.commit()
    return get(db, quote.id)
