"""Saved invoices share client payment records; mail is durable and ownership is enforced."""

import uuid
from datetime import UTC, datetime, timedelta
from decimal import Decimal

import pytest
from sqlalchemy import func, select

from app.core.config import get_settings
from app.models import AuditLog, Notification, User
from app.models.enums import OrderStatus, UserRole
from app.models.production import Quote
from app.models.support import EmailOutbox
from app.services import email_outbox, notify
from tests.conftest import make_order, make_worker, token_for


@pytest.fixture(autouse=True)
def no_real_mail(monkeypatch):
    monkeypatch.setattr(get_settings(), "resend_api_key", "")
    monkeypatch.setattr(notify, "dispatch", lambda messages: None)


def call(client, user, method, path, body=None, status=200):
    response = client.request(method, "/api/v1" + path, headers=token_for(user), json=body)
    assert response.status_code == status, response.text
    return response.json()


def setup(db, *, owner=None):
    admin = make_worker(db, role=UserRole.ADMIN)
    order = make_order(db, status=OrderStatus.ORDER_RECEIVED)
    if owner:
        order.client_id = owner.id
        db.commit()
    customer = db.get(User, order.client_id)
    body = {"client_id": str(customer.id), "order_id": str(order.id), "amount": "123.45",
            "description": "Transcription of supplied recording", "payment_plan": "split", "valid_days": 14,
            "request_id": str(uuid.uuid4())}
    return admin, order, customer, body


def test_invoice_creation_list_preview_and_client_payment_record(client, db):
    admin, order, customer, body = setup(db)
    created = call(client, admin, "POST", "/admin/invoices", body, status=201)
    qid = created["id"]
    assert created["client_id"] == str(customer.id) and created["quote"]["amount"] == "123.45"
    assert created["delivery"]["status"] == "not_sent"
    assert created["quote"]["next_payment"]["amount"] == "61.73"  # Odd cent is never lost.
    assert db.scalar(select(func.count()).select_from(EmailOutbox)) == 0
    mine = call(client, customer, "GET", f"/client/orders/{order.id}/invoice")
    assert mine["quote"]["id"] == qid and mine["quote"]["amount"] == "123.45"
    assert mine["invoice_number"] == created["number"] and mine["description"] == body["description"]
    assert call(client, admin, "GET", f"/client/orders/{order.id}/invoice")["client"] == customer.full_name
    repeat = call(client, admin, "POST", "/admin/invoices", body, status=201)
    assert repeat["id"] == qid and db.scalar(select(func.count()).select_from(Quote)) == 1
    listed = call(client, admin, "GET", "/admin/invoices?status=unpaid")
    assert [row["id"] for row in listed["items"]] == [qid]
    assert call(client, admin, "GET", f"/admin/invoices/{qid}")["description"] == body["description"]
    assert call(client, admin, "GET", "/admin/invoices?q=does-not-match")["items"] == []
    assert db.scalar(select(AuditLog).where(AuditLog.action == "invoice.created"))


def test_invoice_permissions_owner_validation_and_payment_protection(client, db):
    admin, order, customer, body = setup(db)
    worker, other = make_worker(db), make_worker(db, role=UserRole.CLIENT)
    for person in [worker, customer]:
        call(client, person, "POST", "/admin/invoices", body, status=403)
        call(client, person, "GET", "/admin/invoices/options", status=403)
    call(client, admin, "POST", "/admin/invoices", {**body, "client_id": str(other.id)}, status=400)
    created = call(client, admin, "POST", "/admin/invoices", body, status=201)
    qid = created["id"]
    call(client, other, "GET", f"/client/orders/{order.id}/invoice", status=404)
    call(client, worker, "POST", f"/admin/invoices/{qid}/send", {"request_id": str(uuid.uuid4())}, status=403)
    quote = db.get(Quote, uuid.UUID(qid))
    quote.payment_status, order.accepted_quote_id = "paid", quote.id
    db.commit()
    call(client, admin, "POST", "/admin/invoices", {**body, "request_id": str(uuid.uuid4()), "current_quote_id": qid, "amount": "999.00"}, status=409)
    db.refresh(quote)
    assert str(quote.amount) == "123.45"
    assert not call(client, admin, "GET", "/admin/invoices/options")["orders"]


def test_invoice_send_is_durable_idempotent_and_reports_actual_delivery(client, db, monkeypatch):
    admin, order, customer, body = setup(db)
    invoice = call(client, admin, "POST", "/admin/invoices", body, status=201)
    request = {"request_id": str(uuid.uuid4())}
    route = f"/admin/invoices/{invoice['id']}/send"
    queued = call(client, admin, "POST", route, request)
    assert queued["delivery"]["status"] == "queued" and not queued["email_configured"]
    call(client, admin, "POST", route, request)
    rows = db.scalars(select(EmailOutbox)).all()
    assert len(rows) == 1 and rows[0].payload["to"] == customer.email
    assert f"/client/invoices?order={order.id}" == rows[0].payload["href"]
    notices = db.scalars(select(Notification).where(Notification.kind == "invoice_ready")).all()
    assert len(notices) == 1 and notices[0].user_id == customer.id
    assert email_outbox.flush(db) == 0
    delivered = []
    monkeypatch.setattr(get_settings(), "resend_api_key", "fake-provider-key")
    monkeypatch.setattr(email_outbox, "send_email", lambda **kwargs: (delivered.append(kwargs) or {"status": "sent"}))
    assert email_outbox.flush(db) == 1
    sent = call(client, admin, "GET", f"/admin/invoices/{invoice['id']}")
    assert sent["delivery"]["status"] == "sent" and sent["delivery"]["sent_at"]
    assert delivered[0]["to_email"] == customer.email and "USD 123.45" in delivered[0]["text"]


def test_replaced_and_expired_invoices_are_not_emailed(client, db, monkeypatch):
    admin, _order, _customer, body = setup(db)
    old = call(client, admin, "POST", "/admin/invoices", body, status=201)
    call(client, admin, "POST", f"/admin/invoices/{old['id']}/send", {"request_id": str(uuid.uuid4())})
    current = call(client, admin, "POST", "/admin/invoices", {**body, "current_quote_id": old["id"], "amount": "88.00", "request_id": str(uuid.uuid4())}, status=201)
    assert [row["id"] for row in call(client, admin, "GET", "/admin/invoices")["items"]] == [current["id"]]
    call(client, admin, "GET", f"/admin/invoices/{old['id']}", status=409)
    call(client, admin, "POST", f"/admin/invoices/{old['id']}/send", {"request_id": str(uuid.uuid4())}, status=409)
    monkeypatch.setattr(get_settings(), "resend_api_key", "fake-provider-key")
    monkeypatch.setattr(email_outbox, "send_email", lambda **kwargs: pytest.fail("A stale invoice was sent"))
    assert email_outbox.flush(db) == 0
    quote = db.get(Quote, uuid.UUID(current["id"]))
    quote.expires_at = datetime.now(UTC) - timedelta(days=1)
    db.commit()
    call(client, admin, "POST", f"/admin/invoices/{current['id']}/send", {"request_id": str(uuid.uuid4())}, status=409)


def test_superadmin_can_be_billed_for_their_own_client_order(client, db):
    owner = make_worker(db, role=UserRole.SUPER_ADMIN)
    admin, _order, _customer, body = setup(db, owner=owner)
    options = call(client, admin, "GET", "/admin/invoices/options")
    assert str(owner.id) in {person["id"] for person in options["clients"]}
    assert call(client, admin, "POST", "/admin/invoices", body, status=201)["client_id"] == str(owner.id)


def test_unreviewed_estimates_are_not_invoices_and_do_not_break_pagination(client, db):
    admin, _order, _customer, body = setup(db)
    issued = call(client, admin, "POST", "/admin/invoices", body, status=201)
    for breakdown in ({}, {"reviewed": False}, {"estimate": "automatic"}):
        order = make_order(db, status=OrderStatus.ORDER_RECEIVED, matter_name="Awaiting quote")
        draft = Quote(order_id=order.id, amount=Decimal("0.06"), currency="USD", breakdown=breakdown,
                      expires_at=datetime.now(UTC) + timedelta(days=14), payment_status="unpaid")
        db.add(draft)
        db.commit()
        call(client, admin, "GET", f"/admin/invoices/{draft.id}", status=409)
    listed = call(client, admin, "GET", "/admin/invoices?limit=1")
    assert [row["id"] for row in listed["items"]] == [issued["id"]]
    assert listed["has_more"] is False
    assert listed["items"][0]["quote"]["amount"] == "123.45"
    assert call(client, admin, "GET", "/admin/invoices?q=Awaiting%20quote")["items"] == []


@pytest.mark.parametrize("status", ["paid", "deposit_paid", "secured", "refunded"])
def test_existing_payment_records_without_review_metadata_remain_visible(client, db, status):
    admin, order, _customer, _body = setup(db)
    quote = Quote(order_id=order.id, amount=Decimal("75.00"), currency="USD", breakdown={},
                  expires_at=datetime.now(UTC) + timedelta(days=14), payment_status=status)
    db.add(quote)
    db.commit()
    listed = call(client, admin, "GET", f"/admin/invoices?status={status}")
    assert len(listed["items"]) == 1
    assert listed["items"][0]["quote"]["payment_status"] == status
