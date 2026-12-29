"""Stripe Checkout with signed, idempotent payment confirmation."""

import logging
import uuid
from datetime import UTC, datetime, timedelta

import stripe
from sqlalchemy import and_, or_, select

from app import audit
from app.core.config import get_settings
from app.core.errors import Conflict, DomainError, NotFound
from app.models import Order
from app.models.production import PaymentEvent, Quote, StripeEvent
from app.payments.terms import next_payment, quote_cents
from app.services.intake import latest_quote, owned_order

logger = logging.getLogger(__name__)


def simulating() -> bool:
    """The pretend payment page. A Stripe key turns it off, so adding one is all it takes to switch over."""
    settings = get_settings()
    return settings.payments_simulated and not settings.stripe_secret_key and settings.environment != "production"


def is_simulated(session_id) -> bool:
    return bool(session_id) and session_id.startswith("sim_")


def is_test_payment(session_id) -> bool:
    """Pretend payments and Stripe test mode: no real money moved."""
    return is_simulated(session_id) or (bool(session_id) and session_id.startswith("cs_test_"))

def stripe_client():
    settings = get_settings()
    if not settings.stripe_secret_key:
        raise Conflict("Card payments are not configured. Contact support.", code="PAYMENTS_NOT_CONFIGURED")
    return stripe.StripeClient(settings.stripe_secret_key)


def ensure_balance_authorized(q):
    """Older orders only: the second half was held on the card before work started."""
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
    """Older orders only: collect a second half that is already held on the card."""
    if q.payment_status != "secured":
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


_LINE = {"deposit": "first 50%", "balance": "final 50%", "full": "full payment"}


def checkout(db, user, order_id):
    order = owned_order(db, user, order_id, lock=True)
    from app.models.enums import OrderStatus

    q = db.get(Quote, order.accepted_quote_id) if order.accepted_quote_id else latest_quote(db, order.id)
    from app.services.intake import reviewed_quote

    if not reviewed_quote(q):
        raise Conflict("An administrator must issue a quote first")
    if q.payment_status == "paid":
        raise Conflict("This quote is already paid")
    legacy_paid = q.payment_status in {"deposit_paid", "secured"}
    if legacy_paid and order.accepted_quote_id is None:
        order.accepted_quote_id = q.id
    if (q.accepted_at is None and not legacy_paid) or order.accepted_quote_id != q.id:
        raise Conflict("Accept the quotation on the Invoices page before paying.", code="QUOTE_ACCEPTANCE_REQUIRED")
    order_stage = _stage(db, order, q)
    finished = order_stage == "awaiting_payment"
    due = next_payment(q, order_stage)
    if due is None:
        raise Conflict("There is nothing to pay on this order")
    stage = due["stage"]
    balance = stage == "balance"
    if not due["payable"]:
        raise Conflict("The second half is due once your transcript is ready.", code="BALANCE_NOT_DUE")
    expires = q.expires_at.replace(tzinfo=UTC) if q.expires_at.tzinfo is None else q.expires_at
    waiting = order.status in {OrderStatus.ORDER_RECEIVED, OrderStatus.INTAKE_REVIEW}
    if expires <= datetime.now(UTC) and q.accepted_at is None and waiting:
        raise Conflict("This quote expired. Request a new quote.", code="QUOTE_EXPIRED")
    # Files only hold up a payment before the work starts.
    if order.commercial_gate_required and waiting and not finished:
        from app.services.intake import require_recordings

        require_recordings(db, order)
    session_id = q.balance_session_id if balance else q.checkout_session_id
    if simulating():
        if not is_simulated(session_id):
            _start(db, user, order, q, stage, f"sim_{uuid.uuid4().hex}")
        return {"url": f"/client/pay?order={order.id}"}
    settings = get_settings()
    client = stripe_client()
    returned = f"{settings.app_base_url.rstrip('/')}/client/pay/done?order={order.id}"
    session = _find_session(client, session_id)
    if session is not None:
        if session.status == "open":
            return {"url": session.url}
        if session.status == "complete":
            if session.payment_status == "paid":
                # Paid already, but the confirmation never reached us. Never charge a second time.
                _apply_session(db, session)
                return {"url": returned}
            raise Conflict("Payment confirmation is pending. Refresh your order shortly.")
    params = {
        "mode": "payment",
        "client_reference_id": str(q.id),
        "metadata": {"quote_id": str(q.id), "order_id": str(order.id), "stage": stage, "billing_code": q.billing_code},
        # A refused card is reported on the payment itself, which does not carry the page's own details.
        "payment_intent_data": {"metadata": {"quote_id": str(q.id), "order_id": str(order.id), "stage": stage, "billing_code": q.billing_code}},
        "payment_method_types": ["card"],
        "line_items": [
            {
                "price_data": {
                    "currency": q.currency.lower(),
                    "unit_amount": quote_cents(q, stage),
                    "product_data": {"name": f"LexScribe {q.billing_code} · {_LINE[stage]}"},
                },
                "quantity": 1,
            }
        ],
        "success_url": returned,
        "cancel_url": f"{settings.app_base_url.rstrip('/')}/client/invoices?order={order.id}",
    }
    session = client.v1.checkout.sessions.create(
        params, options={"idempotency_key": f"quote-{q.id}-{stage}-{session_id or 'initial'}"}
    )
    _start(db, user, order, q, stage, session.id)
    return {"url": session.url}


def _find_session(client, session_id):
    if not session_id or is_simulated(session_id):
        return None
    try:
        return client.v1.checkout.sessions.retrieve(session_id)
    except stripe.InvalidRequestError as exc:
        # Made with another key, for example before moving from test to live.
        if exc.code == "resource_missing":
            return None
        raise

def _apply_session(db, session):
    """Confirm from a session Stripe itself just gave us, through the same checks as the webhook."""
    event = {"id": session.id, "type": "checkout.session.completed", "data": {"object": session.to_dict()}}
    apply_paid_session(db, event)

def confirm_payment(db, user, order_id):
    """Ask Stripe whether the current payment went through, for when its webhook is late or cannot reach us.

    The browser only says which order. Whether it is paid comes from Stripe.
    """
    order = owned_order(db, user, order_id, lock=True)
    q = db.get(Quote, order.accepted_quote_id, populate_existing=True) if order.accepted_quote_id else None
    return _confirm(db, q)


def _confirm(db, q):
    if q is None or q.payment_status == "refunded":
        return {"status": "unpaid"}
    if q.payment_status == "unpaid":
        session_id = q.checkout_session_id
    elif q.payment_status == "deposit_paid" and q.balance_session_id:
        session_id = q.balance_session_id
    else:
        return {"status": "paid"}
    if not session_id or is_simulated(session_id):
        return {"status": "unpaid"}
    session = _find_session(stripe_client(), session_id)
    if session is None or session.status != "complete":
        return {"status": "unpaid"}
    if session.payment_status != "paid":
        return {"status": "processing"}
    _apply_session(db, session)
    return {"status": "paid"}


def recover_payments(db, now=None) -> int:
    """Confirm clients who paid and closed the page when no webhook reached us. Stripe pages last one day."""
    if not get_settings().stripe_secret_key:
        return 0
    since = (now or datetime.now(UTC)) - timedelta(days=2)
    waiting = db.scalars(
        select(Quote.id)
        .join(Order, Order.accepted_quote_id == Quote.id)
        .where(
            Quote.updated_at >= since,
            or_(
                and_(Quote.payment_status == "unpaid", Quote.checkout_session_id.is_not(None)),
                and_(Quote.payment_status == "deposit_paid", Quote.balance_session_id.is_not(None)),
            ),
        )
    ).all()
    found = 0
    for quote_id in waiting:
        try:
            q = db.scalar(select(Quote).where(Quote.id == quote_id).with_for_update().execution_options(populate_existing=True))
            before = q.payment_status
            _confirm(db, q)
            found += q.payment_status != before
            db.commit()
        except Exception:  # One bad payment must not stop the rest; tried again next time.
            db.rollback()
            logger.exception("Could not check the payment for quote %s", quote_id)
    return found


def _start(db, user, order, q, stage, session_id):
    if stage == "balance":
        q.balance_session_id = session_id
    else:
        q.checkout_session_id = session_id
    audit.record(db, actor_id=user.id, action="checkout.started", entity_type="quote", entity_id=q.id, meta={"stage": stage})
    db.commit()


def simulate_payment(db, user, order_id):
    """Stand in for Stripe's confirmation, through the same checks a real one goes through."""
    if not simulating():
        raise NotFound("Test payments are off")
    checkout(db, user, order_id)
    order = owned_order(db, user, order_id, lock=True)
    q = db.get(Quote, order.accepted_quote_id)
    stage = next_payment(q, _stage(db, order, q))["stage"]
    session_id = q.balance_session_id if stage == "balance" else q.checkout_session_id
    apply_paid_session(
        db,
        {
            "id": f"evt_{session_id}",
            "type": "checkout.session.completed",
            "data": {
                "object": {
                    "id": session_id,
                    "payment_status": "paid",
                    "amount_total": quote_cents(q, stage),
                    "currency": q.currency.lower(),
                    "metadata": {"quote_id": str(q.id), "stage": stage},
                    "payment_intent": f"pi_{session_id}",
                }
            },
        },
    )


def _stage(db, order, q):
    from app.services import stages

    return stages.current(db, order, q)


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
    q = db.scalar(select(Quote).where(Quote.id == qid).with_for_update().execution_options(populate_existing=True))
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
    if q.payment_status in {"paid", "refunded"} or (stage == "deposit" and q.payment_status in {"deposit_paid", "secured"}):
        # Already confirmed another way. A second row would count as a second payment in Finance.
        return
    if obj.get("payment_status") != "paid":
        return
    if stage == "balance":
        if q.payment_status != "deposit_paid":
            raise DomainError("The first half must be paid before the second")
        q.payment_status = "paid"
        q.balance_payment_intent_id = obj.get("payment_intent")
    else:
        if stage == "deposit" and q.payment_plan != "split":
            raise DomainError("Unexpected deposit payment")
        q.payment_status = "deposit_paid" if stage == "deposit" else "paid"
        q.payment_intent_id = obj.get("payment_intent")
    from app.services import leads
    leads.sync_order(db, db.get(Order, q.order_id), q.payment_status, f"payment:{event["id"]}")
    db.add(PaymentEvent(provider_id=event["id"], quote_id=q.id))
    db.add(
        StripeEvent(
            event_id=event["id"],
            type=event["type"],
            outcome="paid",
            quote_id=q.id,
            stage=stage,
            amount_cents=quote_cents(q, stage),
            currency=q.currency.upper(),
            payment_intent_id=obj.get("payment_intent"),
            livemode=bool(event.get("livemode", obj.get("livemode"))),
        )
    )
    # A push is the admin's release approval. Confirming its final payment must
    # unlock it even when the earlier display stage was manually selected.
    if q.payment_status == "paid":
        from app.services import stages

        order = db.get(Order, q.order_id)
        if order.accepted_quote_id == q.id and stages.has_transcript(db, order) and stages.waiting_to_push(db, order) is None:
            order.stage_override = "finalised"
            order.stage_override_for = stages._situation(order, q)
    audit.record(
        db,
        actor_id=None,
        action="payment.confirmed",
        entity_type="quote",
        entity_id=q.id,
        meta={"event_id": event["id"], "stage": stage},
    )
    db.commit()
