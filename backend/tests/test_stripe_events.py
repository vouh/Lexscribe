"""Stripe events beyond a successful payment: refusals, refunds, stray payments and missed confirmations."""

import hashlib
import hmac
import json
import time

from sqlalchemy import select

from app.core.config import get_settings
from app.models import Notification
from app.models.enums import UserRole
from app.models.production import PaymentEvent, StripeEvent
from app.payments import checkout
from tests.conftest import make_worker, token_for
from tests.test_stripe_checkout import paying  # noqa: F401 - fixture


def send(paying, kind, obj, event_id, **extra):  # noqa: F811
    raw = json.dumps({"id": event_id, "object": "event", "type": kind, "data": {"object": obj}, **extra})
    stamp = int(time.time())
    signature = hmac.new(b"whsec_x", f"{stamp}.{raw}".encode(), hashlib.sha256).hexdigest()
    answer = paying.client.post(
        "/api/v1/payments/stripe/webhook", content=raw, headers={"stripe-signature": f"t={stamp},v1={signature}"}
    )
    assert answer.status_code == 200, answer.text
    return answer.json()


def log(paying, **params):  # noqa: F811
    admin = make_worker(paying.db, role=UserRole.ADMIN)
    return paying.client.get("/api/v1/admin/stripe-events", params=params, headers=token_for(admin)).json()


def kinds(db):
    return [n.kind for n in db.scalars(select(Notification))]


def test_refused_card_is_logged_once_and_admins_are_told(paying):  # noqa: F811
    paying.call("checkout")
    sent = paying.stripe.made[0][0]["payment_intent_data"]["metadata"]
    intent = {"id": "pi_1", "object": "payment_intent", "amount": 750, "currency": "usd", "metadata": sent,
              "last_payment_error": {"message": "Your card has insufficient funds.", "decline_code": "insufficient_funds"}}  # fmt: skip
    assert send(paying, "payment_intent.payment_failed", intent, "evt_f")["handled"]
    assert send(paying, "payment_intent.payment_failed", intent, "evt_f")["duplicate"]
    [row] = log(paying, outcome="failed")["items"]
    assert row["amount"] == "7.50" and "insufficient funds" in row["reason"]
    assert kinds(paying.db).count("payment_failed") == 1
    assert paying.quote.payment_status == "unpaid"


def test_partial_refund_keeps_the_order_and_a_full_one_closes_it(paying):  # noqa: F811
    paying.call("checkout")
    paying.stripe.pay("cs_test_1")
    paying.call("confirm-payment")
    charge = {"id": "ch_1", "object": "charge", "currency": "usd", "amount": 750, "payment_intent": "pi_cs_test_1"}
    send(paying, "charge.refunded", {**charge, "amount_refunded": 200}, "evt_r1")
    assert (paying.quote.payment_status, paying.quote.refunded_cents) == ("deposit_paid", 200)
    # Stripe reports the running total, not the size of this refund.
    send(paying, "charge.refunded", {**charge, "amount_refunded": 750}, "evt_r2")
    assert (paying.quote.payment_status, paying.quote.refunded_cents) == ("refunded", 750)
    # An older event arriving late takes nothing back, and the order can't be paid by a replay.
    send(paying, "charge.refunded", {**charge, "amount_refunded": 200}, "evt_r0")
    send(paying, "checkout.session.completed", paying.stripe.sessions["cs_test_1"], "evt_again")
    assert (paying.quote.payment_status, paying.quote.refunded_cents) == ("refunded", 750)

    admin = make_worker(paying.db, role=UserRole.ADMIN)
    money = paying.client.get("/api/v1/admin/finance", headers=token_for(admin)).json()
    assert (money["clients"]["collected"], money["clients"]["refunded"], money["net"]) == ("7.50", "7.50", "0.00")
    assert money["clients"]["awaiting"] == "0.00"
    # A new quote can follow.
    again = paying.client.post(f"/api/v1/admin/orders/{paying.oid}/quote", headers=token_for(admin),
                               json={"amount": "20.00", "reason": "Agreed again after refund"})  # fmt: skip
    assert again.status_code == 200, again.text


def test_payment_that_does_not_match_is_flagged_not_retried(paying):  # noqa: F811
    paying.call("checkout")
    paying.stripe.pay("cs_test_1")
    stray = {**paying.stripe.sessions["cs_test_1"], "id": "cs_test_old"}
    send(paying, "checkout.session.completed", stray, "evt_s")
    assert paying.quote.payment_status == "unpaid" and "payment_problem" in kinds(paying.db)
    assert [r["outcome"] for r in log(paying)["items"]] == ["problem"]


def test_events_from_elsewhere_or_the_other_mode_are_ignored(paying, monkeypatch):  # noqa: F811
    paying.call("checkout")
    paying.stripe.pay("cs_test_1")
    session = paying.stripe.sessions["cs_test_1"]
    assert not send(paying, "checkout.session.completed", {"id": "cs_other", "object": "checkout.session"}, "evt_o")["handled"]
    monkeypatch.setattr(get_settings(), "stripe_secret_key", "sk_live_x")
    assert not send(paying, "checkout.session.completed", session, "evt_t", livemode=False)["handled"]
    assert paying.quote.payment_status == "unpaid" and not paying.db.scalars(select(StripeEvent)).all()


def test_client_who_paid_and_closed_the_page_is_found(paying):  # noqa: F811
    paying.call("checkout")
    assert checkout.recover_payments(paying.db) == 0
    paying.stripe.pay("cs_test_1")
    assert checkout.recover_payments(paying.db) == 1
    assert paying.quote.payment_status == "deposit_paid"
    assert checkout.recover_payments(paying.db) == 0
    assert len(paying.db.scalars(select(PaymentEvent)).all()) == 1
    assert log(paying)["items"][0]["outcome"] == "paid"


def test_only_admins_see_the_log(paying):  # noqa: F811
    worker = make_worker(paying.db)
    assert paying.client.get("/api/v1/admin/stripe-events", headers=token_for(worker)).status_code == 403
