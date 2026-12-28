"""Stripe Checkout with Stripe's own object types, so a change in the library shows up here."""

import hashlib
import hmac
import json
import time
from types import SimpleNamespace

import pytest
import stripe
from sqlalchemy import select

from app.core.config import get_settings
from app.models.production import PaymentEvent, Quote
from app.payments import checkout
from tests.conftest import token_for
from tests.test_production_e2e import scanned, setup_order


class FakeStripe:
    def __init__(self):
        self.made, self.sessions = [], {}
        sessions = SimpleNamespace(create=self.create, retrieve=self.retrieve)
        self.v1 = SimpleNamespace(checkout=SimpleNamespace(sessions=sessions))

    def create(self, params, options):
        self.made.append((params, options))
        item = params["line_items"][0]["price_data"]
        sid = f"cs_test_{len(self.made)}"
        self.sessions[sid] = {
            "id": sid, "object": "checkout.session", "status": "open", "payment_status": "unpaid",
            "url": f"https://checkout.stripe.com/{sid}", "metadata": params["metadata"],
            "amount_total": item["unit_amount"], "currency": item["currency"], "payment_intent": None,
        }  # fmt: skip
        return self.retrieve(sid)

    def retrieve(self, sid):
        if sid not in self.sessions:
            raise stripe.InvalidRequestError("No such session", "id", code="resource_missing")
        return stripe.checkout.Session.construct_from(self.sessions[sid], "k")

    def pay(self, sid, payment_status="paid"):
        self.sessions[sid].update(status="complete", payment_status=payment_status, payment_intent=f"pi_{sid}")


@pytest.fixture
def paying(client, db, monkeypatch):
    fake = FakeStripe()
    monkeypatch.setattr(checkout, "stripe_client", lambda: fake)
    settings = get_settings()
    monkeypatch.setattr(settings, "stripe_secret_key", "sk_test_x")
    monkeypatch.setattr(settings, "stripe_webhook_secret", "whsec_x")
    monkeypatch.setattr(settings, "payments_simulated", True)  # The key wins over pretend payments.
    monkeypatch.setattr(settings, "app_base_url", "http://localhost:3000")
    customer, _, oid = setup_order(client, db)
    scanned(db, oid)

    def call(action):
        return client.post(f"/api/v1/client/orders/{oid}/{action}", headers=token_for(customer))

    quote = db.scalar(select(Quote).where(Quote.order_id == oid))
    return SimpleNamespace(stripe=fake, call=call, quote=quote, oid=oid, client=client, db=db)


def webhook(paying, sid, secret="whsec_x"):
    session = paying.stripe.sessions[sid]
    raw = json.dumps({"id": f"evt_{sid}", "object": "event", "type": "checkout.session.completed", "data": {"object": session}})
    stamp = int(time.time())
    signature = hmac.new(secret.encode(), f"{stamp}.{raw}".encode(), hashlib.sha256).hexdigest()
    return paying.client.post(
        "/api/v1/payments/stripe/webhook", content=raw, headers={"stripe-signature": f"t={stamp},v1={signature}"}
    )


def payments(paying):
    return len(list(paying.db.scalars(select(PaymentEvent))))


def test_pay_opens_stripe_and_returning_confirms_it_once(paying):
    opened = paying.call("checkout")
    assert opened.json() == {"url": "https://checkout.stripe.com/cs_test_1"}
    params = paying.stripe.made[0][0]
    assert params["success_url"] == f"http://localhost:3000/client/pay/done?order={paying.oid}"
    assert params["cancel_url"] == f"http://localhost:3000/client/invoices?order={paying.oid}"
    # Coming back without paying changes nothing, and Pay reopens the same page.
    assert paying.call("confirm-payment").json() == {"status": "unpaid"}
    assert paying.call("checkout").json() == opened.json() and len(paying.stripe.made) == 1
    paying.stripe.pay("cs_test_1", "unpaid")
    assert paying.call("confirm-payment").json() == {"status": "processing"} and payments(paying) == 0

    paying.stripe.pay("cs_test_1")
    assert paying.call("confirm-payment").json() == {"status": "paid"}
    assert paying.quote.payment_status == "deposit_paid"
    # The webhook for the same payment arrives afterwards.
    assert webhook(paying, "cs_test_1").status_code == 200
    assert paying.call("confirm-payment").json() == {"status": "paid"}
    assert payments(paying) == 1


def test_signed_webhook_confirms_and_a_forged_one_does_not(paying):
    paying.call("checkout")
    paying.stripe.pay("cs_test_1")
    assert webhook(paying, "cs_test_1", secret="whsec_wrong").status_code == 400
    assert paying.quote.payment_status == "unpaid"
    assert webhook(paying, "cs_test_1").json() == {"received": True, "handled": True}
    assert webhook(paying, "cs_test_1").status_code == 200
    assert paying.quote.payment_status == "deposit_paid" and payments(paying) == 1


def test_paid_but_unconfirmed_is_not_charged_again(paying):
    paying.call("checkout")
    paying.stripe.pay("cs_test_1")
    assert "/client/pay/done?order=" in paying.call("checkout").json()["url"]
    assert len(paying.stripe.made) == 1 and paying.quote.payment_status == "deposit_paid"


def test_wrong_amount_is_refused(paying):
    paying.call("checkout")
    paying.stripe.pay("cs_test_1")
    paying.stripe.sessions["cs_test_1"]["amount_total"] = 1
    assert paying.call("confirm-payment").status_code == 400
    assert paying.quote.payment_status == "unpaid"


def test_session_from_another_key_is_replaced(paying):
    paying.call("checkout")
    paying.stripe.sessions.clear()
    assert paying.call("checkout").json()["url"].endswith("cs_test_2")
    assert paying.stripe.made[0][1] != paying.stripe.made[1][1]


def test_stripe_problems_give_a_clear_message(paying, monkeypatch):
    def refuse(*_a, **_k):
        raise stripe.AuthenticationError("Invalid API Key provided")

    monkeypatch.setattr(paying.stripe.v1.checkout.sessions, "create", refuse)
    answer = paying.call("checkout")
    assert answer.status_code == 502 and answer.json()["code"] == "PAYMENTS_NOT_CONFIGURED"
    assert "API Key" not in answer.text and paying.quote.checkout_session_id is None


def test_only_the_buyer_can_check_a_payment(paying):
    from tests.conftest import make_worker

    stranger = make_worker(paying.db)
    url = f"/api/v1/client/orders/{paying.oid}/confirm-payment"
    assert paying.client.post(url, headers=token_for(stranger)).status_code in {403, 404}
