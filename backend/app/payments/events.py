"""Stripe webhook events: payments, refused cards, expired pages and refunds, each applied and logged once."""

import logging

from sqlalchemy import func, or_, select

from app import audit
from app.core.config import get_settings
from app.core.errors import DomainError
from app.models import Order, User
from app.models.production import Quote, StripeEvent
from app.payments.checkout import apply_paid_session
from app.payments.terms import quote_cents

logger = logging.getLogger(__name__)

_PAID = {"checkout.session.completed", "checkout.session.async_payment_succeeded"}
_FAILED = {"payment_intent.payment_failed", "checkout.session.async_payment_failed"}
HANDLED = {*_PAID, *_FAILED, "checkout.session.expired", "charge.refunded"}
_NOT_HANDLED = {"received": True, "handled": False}


def _live_key() -> bool:
    return get_settings().stripe_secret_key.startswith(("sk_live_", "rk_live_"))


def _quote_for(db, obj) -> Quote | None:
    """Our own metadata first, then the ids Stripe gave us. Locked, so two deliveries cannot both apply."""
    import uuid

    def find(where):
        return db.scalar(select(Quote).where(where).with_for_update().execution_options(populate_existing=True))

    try:
        quote = find(Quote.id == uuid.UUID((obj.get("metadata") or {}).get("quote_id", "")))
    except (ValueError, TypeError):
        quote = None
    if quote is None and obj.get("object") == "checkout.session":
        quote = find(or_(Quote.checkout_session_id == obj["id"], Quote.balance_session_id == obj["id"]))
    intent = obj["id"] if obj.get("object") == "payment_intent" else obj.get("payment_intent")
    if quote is None and isinstance(intent, str):
        quote = find(or_(Quote.payment_intent_id == intent, Quote.balance_payment_intent_id == intent))
    return quote


def _add(db, event, obj, quote, outcome, cents, *, reason=None):
    intent = obj["id"] if obj.get("object") == "payment_intent" else obj.get("payment_intent")
    db.add(
        StripeEvent(
            event_id=event["id"],
            type=event["type"],
            outcome=outcome,
            quote_id=quote.id,
            stage=(obj.get("metadata") or {}).get("stage"),
            amount_cents=cents or 0,
            currency=(obj.get("currency") or quote.currency).upper(),
            payment_intent_id=intent if isinstance(intent, str) else None,
            reason=reason[:300] if reason else None,
            livemode=bool(event.get("livemode")),
        )
    )


def _refusal(obj) -> str:
    error = obj.get("last_payment_error") or {}
    message = error.get("message") or "The bank did not complete the payment."
    code = error.get("decline_code") or ""
    # "generic_decline" says nothing the message doesn't.
    return f"{message} ({code.replace('_', ' ')})" if code and code != "generic_decline" else message


def _refund(db, event, obj, quote) -> None:
    """Stripe sends the running total for the charge, so only what is new is added."""
    intent = obj.get("payment_intent")
    before = db.scalar(
        select(func.coalesce(func.sum(StripeEvent.amount_cents), 0)).where(
            StripeEvent.outcome == "refunded", StripeEvent.payment_intent_id == intent
        )
    )
    new = max(0, (obj.get("amount_refunded") or 0) - before)
    _add(db, event, obj, quote, "refunded", new)
    if not new:
        return
    quote.refunded_cents = (quote.refunded_cents or 0) + new
    collected = quote_cents(quote, "deposit" if quote.payment_status in {"deposit_paid", "secured"} else "full")
    # A partial refund leaves the order standing. Returning everything closes it.
    if quote.payment_status != "refunded" and quote.refunded_cents >= collected:
        quote.refunded_from, quote.payment_status = quote.payment_status, "refunded"
    audit.record(
        db, actor_id=None, action="payment.refunded", entity_type="quote", entity_id=quote.id,
        meta={"event_id": event["id"], "amount": f"{new / 100:.2f} {quote.currency}", "full": quote.payment_status == "refunded"},
    )  # fmt: skip


def handle_event(db, event: dict) -> dict:
    """Apply one verified event. Anything that is not ours is acknowledged, so Stripe stops resending it."""
    kind = event["type"]
    if kind not in HANDLED or bool(event.get("livemode")) != _live_key():
        return _NOT_HANDLED
    obj = event["data"]["object"]
    quote = _quote_for(db, obj)
    if quote is None:
        logger.warning("Stripe event %s (%s) matched no invoice", event["id"], kind)
        db.rollback()
        return _NOT_HANDLED
    if db.scalar(select(StripeEvent.id).where(StripeEvent.event_id == event["id"])):
        db.rollback()
        return {"received": True, "duplicate": True}

    if kind in _PAID:
        try:
            apply_paid_session(db, event)
        except DomainError as exc:
            # Money arrived for a replaced page or a different amount. Resending cannot fix it; a person must look.
            _add(db, event, obj, quote, "problem", obj.get("amount_total"), reason=exc.message)
            audit.record(db, actor_id=None, action="payment.problem", entity_type="quote", entity_id=quote.id,
                         meta={"event_id": event["id"], "reason": exc.message})  # fmt: skip
    elif kind in _FAILED:
        reason = _refusal(obj)
        _add(db, event, obj, quote, "failed", obj.get("amount") or obj.get("amount_total"), reason=reason)
        audit.record(db, actor_id=None, action="payment.failed", entity_type="quote", entity_id=quote.id,
                     meta={"event_id": event["id"], "reason": reason})  # fmt: skip
    elif kind == "checkout.session.expired":
        _add(db, event, obj, quote, "expired", obj.get("amount_total"))
    else:
        _refund(db, event, obj, quote)
    db.commit()
    return {"received": True, "handled": True}


def stripe_log(db, *, outcome=None, offset=0, limit=50) -> dict:
    """What Stripe told us, newest first."""
    where = [StripeEvent.outcome == outcome] if outcome else []
    rows = db.execute(
        select(StripeEvent, Order, User.full_name)
        .join(Quote, Quote.id == StripeEvent.quote_id)
        .join(Order, Order.id == Quote.order_id)
        .join(User, User.id == Order.client_id)
        .where(*where)
        .order_by(StripeEvent.created_at.desc(), StripeEvent.id)
        .offset(offset)
        .limit(limit)
    )
    settings = get_settings()
    key = settings.stripe_secret_key
    return {
        "mode": "off" if not key else "live" if _live_key() else "test",
        "webhook_configured": bool(settings.stripe_webhook_secret),
        "total": db.scalar(select(func.count()).select_from(StripeEvent).where(*where)) or 0,
        "items": [
            {
                "id": str(row.id),
                "at": row.created_at,
                "event_id": row.event_id,
                "outcome": row.outcome,
                "stage": row.stage,
                "amount": f"{row.amount_cents / 100:.2f}",
                "currency": row.currency,
                "payment_intent_id": row.payment_intent_id,
                "reason": row.reason,
                "test": not row.livemode,
                "order_id": str(order.id),
                "reference": order.reference,
                "client": client,
            }
            for row, order, client in rows
        ],
    }
