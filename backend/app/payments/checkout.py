"""Stripe Checkout with signed, idempotent payment confirmation."""

import uuid
from datetime import UTC, datetime

import stripe
from sqlalchemy import select

from app import audit
from app.core.config import get_settings
from app.core.errors import Conflict, DomainError
from app.models.production import PaymentEvent, Quote
from app.services.intake import latest_quote, owned_order


def stripe_client():
    settings = get_settings()
    if not settings.stripe_secret_key:
        raise Conflict("Card payments are not configured. Contact support.", code="PAYMENTS_NOT_CONFIGURED")
    return stripe.StripeClient(settings.stripe_secret_key)


def quote_cents(q, stage):
    total = int(q.amount * 100)
    return (total + 1) // 2 if stage == "deposit" else total // 2 if stage == "balance" else total


def ensure_balance_authorized(q):
    if not q.balance_payment_intent_id:
        raise Conflict(
            "Authorize the remaining balance before production", code="BALANCE_AUTHORIZATION_REQUIRED"
        )
    intent = stripe_client().v1.payment_intents.retrieve(q.balance_payment_intent_id)
    expected = quote_cents(q, "balance")
    valid = (intent.status == "requires_capture" and intent.amount_capturable == expected) or (
        intent.status == "succeeded" and intent.amount_received == expected
    )
    if not valid or intent.currency != q.currency.lower():
        raise Conflict(
            "The balance authorization expired or changed. Renew it before continuing.",
            code="BALANCE_AUTHORIZATION_REQUIRED",
        )
    return intent


def capture_balance(db, q):
    if q.payment_plan != "bespoke" or q.payment_status == "paid":
        return
    client = stripe_client()
    if not q.balance_payment_intent_id:
        raise Conflict("The remaining balance has not been authorized")
    intent = client.v1.payment_intents.retrieve(q.balance_payment_intent_id)
    expected = quote_cents(q, "balance")
    if (
        intent.status == "requires_capture"
        and intent.amount_capturable == expected
        and intent.currency == q.currency.lower()
    ):
        intent = client.v1.payment_intents.capture(
            q.balance_payment_intent_id,
            {"amount_to_capture": expected},
            options={"idempotency_key": f"delivery-balance-{q.id}"},
        )
    if (
        intent.status != "succeeded"
        or intent.amount_received != expected
        or intent.currency != q.currency.lower()
    ):
        raise Conflict(
            "The balance could not be captured. Delivery remains blocked.", code="BALANCE_CAPTURE_REQUIRED"
        )
    q.payment_status = "paid"
    audit.record(db, actor_id=None, action="payment.balance_captured", entity_type="quote", entity_id=q.id)


def checkout(db, user, order_id):
    order = owned_order(db, user, order_id, lock=True)
    from app.models.enums import OrderStatus

    q = db.get(Quote, order.accepted_quote_id) if order.accepted_quote_id else latest_quote(db, order.id)
    if q is None:
        raise Conflict("An administrator must issue a quote first")
    if q.payment_status == "paid":
        raise Conflict("This quote is already paid")
    balance = q.payment_plan == "bespoke" and q.payment_status in {"deposit_paid", "secured"}
    from app.services import stages

    due = stages.current(db, order, q) == "awaiting_payment"
    if not balance and not due and order.status not in {OrderStatus.ORDER_RECEIVED, OrderStatus.INTAKE_REVIEW}:
        raise Conflict("This order is already in production")
    expires = q.expires_at.replace(tzinfo=UTC) if q.expires_at.tzinfo is None else q.expires_at
    if expires <= datetime.now(UTC) and q.accepted_at is None and not due:
        raise Conflict("This quote expired. Request a new quote.", code="QUOTE_EXPIRED")
    if order.commercial_gate_required:
        from app.services.intake import require_recordings

        require_recordings(db, order)
    settings = get_settings()
    if not settings.stripe_secret_key:
        raise Conflict("Card payments are not configured. Contact support.", code="PAYMENTS_NOT_CONFIGURED")
    client = stripe_client()
    stage = "balance" if balance else "deposit" if q.payment_plan == "bespoke" else "full"
    session_id = q.balance_session_id if balance else q.checkout_session_id
    renew = False
    if balance and q.balance_payment_intent_id:
        intent = client.v1.payment_intents.retrieve(q.balance_payment_intent_id)
        if intent.status == "requires_capture":
            raise Conflict("The remaining balance is already authorized")
        if intent.status == "succeeded":
            raise Conflict("The balance capture is being finalized")
        if intent.status != "canceled":
            raise Conflict("The balance authorization is still processing")
        renew = True
    if session_id and not renew:
        session = client.v1.checkout.sessions.retrieve(session_id)
        if session.status == "open":
            return {"url": session.url}
        if session.status == "complete":
            raise Conflict("Payment confirmation is pending. Refresh your order shortly.")
    params = {
        "mode": "payment",
        "client_reference_id": str(q.id),
        "metadata": {"quote_id": str(q.id), "order_id": str(order.id), "stage": stage},
        "payment_method_types": ["card"],
        "line_items": [
            {
                "price_data": {
                    "currency": q.currency.lower(),
                    "unit_amount": quote_cents(q, stage),
                    "product_data": {"name": f"Transcript {order.reference} · {stage}"},
                },
                "quantity": 1,
            }
        ],
        "success_url": settings.app_base_url.rstrip("/") + "/client/orders?payment=processing",
        "cancel_url": settings.app_base_url.rstrip("/") + "/client/orders",
    }
    if balance:
        params["payment_intent_data"] = {"capture_method": "manual"}
    session = client.v1.checkout.sessions.create(
        params, options={"idempotency_key": f"quote-{q.id}-{stage}-{session_id or 'initial'}"}
    )
    if balance:
        q.balance_session_id = session.id
    else:
        q.checkout_session_id = session.id
    if q.accepted_at is None:
        q.accepted_at = datetime.now(UTC)
    order.accepted_quote_id = q.id
    audit.record(db, actor_id=user.id, action="quote.accepted", entity_type="quote", entity_id=q.id)
    db.commit()
    return {"url": session.url}


def apply_paid_session(db, event):
    if event["type"] not in {"checkout.session.completed", "checkout.session.async_payment_succeeded"}:
        return
    obj = event["data"]["object"]
    if db.scalar(select(PaymentEvent.id).where(PaymentEvent.provider_id == event["id"])):
        return
    try:
        qid = uuid.UUID(obj.get("metadata", {}).get("quote_id", ""))
    except (ValueError, TypeError):
        raise DomainError("Payment is missing a valid quote", code="INVALID_PAYMENT")
    q = db.scalar(select(Quote).where(Quote.id == qid).with_for_update())
    if db.scalar(select(PaymentEvent.id).where(PaymentEvent.provider_id == event["id"])):
        return
    stage = obj.get("metadata", {}).get("stage", "full")
    if stage not in {"full", "deposit", "balance"}:
        raise DomainError("Unknown payment stage")
    expected_session = (
        q.balance_session_id if q is not None and stage == "balance" else q.checkout_session_id if q else None
    )
    if q is None or expected_session != obj["id"]:
        raise DomainError("Payment does not match its checkout session", code="INVALID_PAYMENT")
    if quote_cents(q, stage) != obj.get("amount_total") or q.currency.lower() != obj.get("currency"):
        raise DomainError("Payment amount or currency does not match", code="INVALID_PAYMENT")
    if q.payment_status == "paid" or (stage == "deposit" and q.payment_status == "secured"):
        db.add(PaymentEvent(provider_id=event["id"], quote_id=q.id))
        db.commit()
        return
    if stage == "balance":
        if q.payment_status not in {"deposit_paid", "secured"} or q.payment_plan != "bespoke":
            raise DomainError("A paid deposit is required before balance authorization")
        q.balance_payment_intent_id = obj.get("payment_intent")
        ensure_balance_authorized(q)
        q.payment_status = "secured"
    else:
        if obj.get("payment_status") != "paid":
            return
        if stage == "deposit" and q.payment_plan != "bespoke":
            raise DomainError("Unexpected deposit payment")
        if stage == "full" and q.payment_plan != "full":
            raise DomainError("Unexpected full payment")
        q.payment_status = "deposit_paid" if stage == "deposit" else "paid"
        q.payment_intent_id = obj.get("payment_intent")
    db.add(PaymentEvent(provider_id=event["id"], quote_id=q.id))
    audit.record(
        db,
        actor_id=None,
        action="payment.confirmed",
        entity_type="quote",
        entity_id=q.id,
        meta={"event_id": event["id"]},
    )
    db.commit()
