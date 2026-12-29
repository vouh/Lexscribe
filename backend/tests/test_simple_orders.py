"""The two-step client order: few details, documents without audio, and no price configured."""

import uuid
from datetime import UTC, datetime, timedelta
from decimal import Decimal

import pytest
from sqlalchemy import select

from app.core.config import get_settings
from app.models import Order
from app.models.enums import OrderStatus, UserRole
from app.models.production import DeliveryVersion, OrderIntake, Quote
from app.payments import checkout
from tests.conftest import make_worker, token_for
from tests.test_production_e2e import post, scanned, setup_order


def simple(**changes):
    return {
        "matter_name": "Team meeting",
        "reference_notes": "A meeting with two speakers",
        "transcript_type": "plain_verbatim",
        "proceeding_type": "non_court",
        "verbatim_mode": "clean",
        "case_type": "non_court",
        "filed_public": False,
        "audio_seconds": 600,
        "file_count": 1,
        "speakers": 2,
        "audio_quality": "good",
        "delivery_tier": "standard",
        "needed_by": "2027-01-08",
        "confidentiality_accepted": True,
        **changes,
    }


DOCUMENT = {"service": "proofreading", "audio_seconds": 0, "file_count": 0}


def test_order_uses_account_details_and_waits_for_a_quote_without_pricing(client, db):
    customer = make_worker(db, role=UserRole.CLIENT)
    estimate = client.post("/api/v1/public/estimate", json=simple())
    assert estimate.status_code == 200 and estimate.json()["bespoke"] and "amount" not in estimate.json()
    order = post(client, customer, "/client/orders", simple(), status=201)
    assert order["quote"] is None
    details = db.scalar(select(OrderIntake).where(OrderIntake.order_id == uuid.UUID(order["id"]))).details
    assert (details["client_name"], details["contact_email"]) == (customer.full_name, customer.email)
    assert details["billing_contact"] == customer.full_name and details["needed_by"] == "2027-01-08"


def test_chosen_date_keeps_the_reviewed_quote(client, db):
    _customer, _admin, oid = setup_order(client, db, needed_by="2027-01-08")
    assert db.scalar(select(Quote).where(Quote.order_id == oid)).amount > 0


def test_order_waits_for_admin_quote_and_legacy_estimate_cannot_be_paid(client, db, simulated):
    customer, admin, _ = setup_order(client, db)
    order = post(client, customer, "/client/orders", simple(audio_seconds=2), status=201)
    oid = uuid.UUID(order["id"])
    assert order["quote"] is None
    assert db.scalar(select(Quote).where(Quote.order_id == oid)) is None
    # Earlier versions created payable quotes from an estimate. Hide and block
    # those without deleting them or changing any existing payment records.
    legacy = Quote(order_id=oid, amount=Decimal("0.06"), breakdown={"items": []},
                   expires_at=datetime.now(UTC) + timedelta(days=1))
    db.add(legacy)
    db.commit()
    scanned(db, oid)
    url = f"/api/v1/client/orders/{oid}"
    assert client.get(url, headers=token_for(customer)).json()["quote"] is None
    assert client.get(url + "/invoice", headers=token_for(customer)).status_code == 404
    assert client.post(url + "/checkout", headers=token_for(customer)).status_code == 409
    assert client.post(url + "/simulate-payment", headers=token_for(customer)).status_code == 409
    post(client, admin, f"/admin/orders/{oid}/quote", {"amount": "80.00", "reason": "Reviewed recording and requirements"})
    invoice = client.get(url + "/invoice", headers=token_for(customer)).json()
    assert invoice["quote"]["amount"] == "80.00"
    assert invoice["quote"]["next_payment"]["amount"] == "40.00"
    assert client.post(url + "/accept-quotation", headers=token_for(customer), json={"quote_id": invoice["quote"]["id"]}).status_code == 200
    assert client.post(url + "/simulate-payment", headers=token_for(customer)).status_code == 204
    paid = client.get(url, headers=token_for(customer)).json()["quote"]
    assert paid["payment_status"] == "deposit_paid"
    assert paid["next_payment"]["amount"] == "40.00" and not paid["next_payment"]["payable"]


@pytest.mark.parametrize("changes", [
    {"audio_seconds": 0, "file_count": 0},
    {"audio_seconds": 0},
    {"file_count": 0},
    {"service": "proofreading", "file_count": 0},
])
def test_recording_details_must_agree(client, db, changes):
    customer = make_worker(db, role=UserRole.CLIENT)
    response = client.post("/api/v1/client/orders", json=simple(**changes), headers=token_for(customer))
    assert response.status_code == 422


@pytest.fixture
def simulated(monkeypatch):
    monkeypatch.setattr(get_settings(), "payments_simulated", True)


def test_only_super_admins_can_test_orders_and_only_with_their_own(client, db):
    admin, owner = make_worker(db, role=UserRole.ADMIN), make_worker(db, role=UserRole.SUPER_ADMIN)
    assert client.post("/api/v1/client/orders", json=simple(), headers=token_for(admin)).status_code == 403
    mine = post(client, owner, "/client/orders", simple(), status=201)["id"]
    theirs = post(client, make_worker(db, role=UserRole.CLIENT), "/client/orders", simple(), status=201)["id"]
    upload = {"filename": "a.mp3", "mime_type": "audio/mpeg", "size_bytes": 10, "kind": "recording"}
    for path, data in (("uploads", upload), ("checkout", None)):
        refused = client.post(f"/api/v1/client/orders/{theirs}/{path}", json=data, headers=token_for(owner))
        assert refused.status_code == 403
        assert client.post(f"/api/v1/client/orders/{mine}/{path}", json=data, headers=token_for(owner)).status_code != 403


def test_simulated_payment_pays_both_halves_once(client, db, simulated):
    customer, _admin, oid = setup_order(client, db)
    pay = f"/client/orders/{oid}/simulate-payment"
    assert client.post("/api/v1" + pay, headers=token_for(customer)).status_code == 409  # files first
    scanned(db, oid)
    assert post(client, customer, f"/client/orders/{oid}/checkout")["url"] == f"/client/pay?order={oid}"
    quote = db.scalar(select(Quote).where(Quote.order_id == oid))
    assert quote.payment_status == "unpaid"
    assert client.post("/api/v1" + pay, headers=token_for(customer)).status_code == 204
    db.refresh(quote)
    assert quote.payment_status == "deposit_paid"
    assert client.post("/api/v1" + pay, headers=token_for(customer)).status_code == 409  # rest is due at the end
    order = db.get(Order, oid)
    order.stage_override, order.stage_override_for = "awaiting_payment", f"{order.status.value}:deposit_paid"
    db.commit()
    assert client.post("/api/v1" + pay, headers=token_for(customer)).status_code == 204
    db.refresh(quote)
    assert quote.payment_status == "paid"


def test_unpaid_order_already_in_production_can_still_be_paid(client, db, simulated):
    customer, _admin, oid = setup_order(client, db)
    order = db.get(Order, oid)
    order.status = OrderStatus.DRAFT_IN_PROGRESS
    db.commit()
    assert client.post(f"/api/v1/client/orders/{oid}/simulate-payment", headers=token_for(customer)).status_code == 204


def test_simulated_payment_is_refused_when_off_and_in_production(client, db, monkeypatch):
    customer, _admin, oid = setup_order(client, db)
    scanned(db, oid)
    pay = f"/api/v1/client/orders/{oid}/simulate-payment"
    assert client.post(pay, headers=token_for(customer)).status_code == 404
    monkeypatch.setattr(get_settings(), "payments_simulated", True)
    assert checkout.simulating()
    monkeypatch.setattr(get_settings(), "environment", "production")
    assert not checkout.simulating()
    assert db.scalar(select(Quote).where(Quote.order_id == oid)).payment_status == "unpaid"


@pytest.mark.parametrize("payment_status,expected_due", [("unpaid", "75.00"), ("deposit_paid", "37.50")])
def test_pushed_transcript_unlocks_on_payment_without_another_admin_action(client, db, simulated, payment_status, expected_due):
    customer, admin, oid = setup_order(client, db)
    order = db.get(Order, oid)
    quote = db.scalar(select(Quote).where(Quote.order_id == oid))
    quote.amount, quote.payment_status = Decimal("75.00"), payment_status
    quote.accepted_at = datetime.now(UTC)
    order.accepted_quote_id = quote.id
    # A manual display stage must not require another admin visit after payment.
    order.status = OrderStatus.DRAFT_IN_PROGRESS
    version = DeliveryVersion(order_id=oid, version=1, source_hash="finished", snapshot={"transcript": []},
                              artifacts={}, pdf=b"finished-pdf", docx=b"finished-docx", approved_by=admin.id)
    db.add(version)
    db.commit()
    push = client.post(f"/api/v1/admin/orders/{oid}/push", headers=token_for(admin))
    assert push.status_code == 200 and push.json()["stage"] == "awaiting_payment"
    detail = f"/api/v1/client/orders/{oid}"
    download = f"{detail}/deliveries/{version.id}/pdf"
    before = client.get(detail, headers=token_for(customer)).json()
    assert before["quote"]["next_payment"]["amount"] == expected_due
    assert before["deliveries"] == []
    assert client.get(download, headers=token_for(customer)).status_code == 409
    assert client.get(download + "?view=true", headers=token_for(customer)).status_code == 409
    # Even a stale or manually changed display status cannot bypass the balance.
    order.stage_override, order.stage_override_for = "finalised", f"{order.status.value}:{payment_status}"
    db.commit()
    assert client.get(download, headers=token_for(customer)).status_code == 409
    order.stage_override, order.stage_override_for = "awaiting_payment", f"{order.status.value}:{payment_status}"
    db.commit()
    paid = client.post(f"{detail}/simulate-payment", headers=token_for(customer))
    assert paid.status_code == 204, paid.text
    after = client.get(detail, headers=token_for(customer)).json()
    assert after["stage"] == "finalised" and len(after["deliveries"]) == 1
    assert client.get(download, headers=token_for(customer)).content == b"finished-pdf"
    assert client.get(download + "?view=true", headers=token_for(customer)).status_code == 200
