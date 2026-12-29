"""One billing record changes from quotation to invoice to receipt, without charging on acceptance."""

import uuid
from datetime import UTC, datetime, timedelta

import pymupdf
import pytest
from sqlalchemy import func, select

from app.billing_codes import ALPHABET, billing_code
from app.core.config import get_settings
from app.models import AuditLog, Order
from app.models.enums import OrderStatus, UserRole
from app.models.production import DeliveryVersion, PaymentEvent, Quote
from tests.conftest import make_worker, token_for
from tests.test_admin_invoices import call, setup


def text(response):
    assert response.status_code == 200, response.text
    with pymupdf.open(stream=response.content, filetype="pdf") as document:
        return " ".join(page.get_text() for page in document)


@pytest.mark.parametrize("legacy", [False, True])
def test_quote_acceptance_payment_and_receipt_keep_one_short_reference(client, db, monkeypatch, legacy):
    monkeypatch.setattr(get_settings(), "payments_simulated", True)
    admin, order, customer, body = setup(db)
    order.commercial_gate_required = False
    db.commit()
    made = call(client, admin, "POST", "/admin/invoices", body, status=201)
    code, qid = made["number"], made["id"]
    path = f"/api/v1/client/orders/{order.id}"
    head = token_for(customer)
    assert len(code) == 6 and code.startswith("L") and set(code[1:]) <= set(ALPHABET)
    assert made["quote"]["document_type"] == "quotation"
    assert made["quote"]["next_payment"]["amount"] == "61.73"
    assert not made["quote"]["next_payment"]["payable"]
    assert call(client, admin, "GET", "/admin/finance")["clients"]["billed"] == "0.00"
    assert "Quotation" in text(client.get(path + "/invoice/pdf", headers=head))
    assert client.post(path + "/checkout", headers=head).json()["code"] == "QUOTE_ACCEPTANCE_REQUIRED"

    accepted = client.post(path + "/accept-quotation", headers=head, json={"quote_id": qid})
    assert accepted.status_code == 200, accepted.text
    assert accepted.json()["document_type"] == "invoice" and accepted.json()["next_payment"]["payable"]
    again = client.post(path + "/accept-quotation", headers=head, json={"quote_id": qid})
    assert again.json()["accepted_at"] == accepted.json()["accepted_at"]
    assert db.scalar(select(func.count()).select_from(AuditLog).where(AuditLog.action == "quote.accepted")) == 1
    assert db.scalar(select(func.count()).select_from(PaymentEvent)) == 0
    assert db.get(Order, order.id).status == OrderStatus.ORDER_RECEIVED
    assert call(client, admin, "GET", "/admin/finance")["clients"]["billed"] == "123.45"
    assert "Invoice" in text(client.get(path + "/invoice/pdf", headers=head))
    assert client.get(path + "/invoice", headers=head).json()["invoice_number"] == code
    assert client.post(path + "/simulate-payment", headers=head).status_code == 204
    half = client.get(path + "/invoice", headers=head).json()
    assert half["quote"]["payment_status"] == "deposit_paid" and not half["quote"]["next_payment"]["payable"]
    assert client.post(path + "/simulate-payment", headers=head).status_code == 409
    if legacy:
        quote = db.get(Quote, uuid.UUID(qid))
        quote.accepted_at = None  # Imported partial payments may lack a historical acceptance timestamp.
        db.commit()
    db.refresh(order)
    order.status = OrderStatus.DELIVERED
    version = DeliveryVersion(order_id=order.id, version=1, source_hash="test", snapshot={}, artifacts={},
                              pdf=b"final", approved_by=admin.id, pushed_at=datetime.now(UTC))
    db.add(version)
    db.commit()
    download = path + f"/deliveries/{version.id}/pdf"
    assert client.get(download, headers=head).status_code == 409
    assert client.post(path + "/simulate-payment", headers=head).status_code == 204
    final = client.get(path + "/invoice", headers=head).json()
    assert final["invoice_number"] == code and final["quote"]["document_type"] == "receipt"
    assert final["quote"]["next_payment"] is None
    assert "Receipt" in text(client.get(path + "/invoice/pdf", headers=head))
    assert client.get(download, headers=head).content == b"final"
    assert call(client, admin, "GET", f"/admin/invoices?q={code.lower()}")["items"][0]["order_id"] == str(order.id)
    assert code in call(client, customer, "GET", f"/client/orders/{order.id}")["billing_codes"]


def test_expired_replaced_and_foreign_quotations_cannot_be_accepted(client, db):
    admin, order, customer, body = setup(db)
    made = call(client, admin, "POST", "/admin/invoices", body, status=201)
    path = f"/api/v1/client/orders/{order.id}/accept-quotation"
    stranger, worker = make_worker(db, role=UserRole.CLIENT), make_worker(db)
    assert client.post(path, headers=token_for(stranger), json={"quote_id": made["id"]}).status_code == 404
    assert client.post(path, headers=token_for(worker), json={"quote_id": made["id"]}).status_code == 403
    quote = db.get(Quote, uuid.UUID(made["id"]))
    quote.expires_at = datetime.now(UTC) - timedelta(seconds=1)
    db.commit()
    assert client.post(path, headers=token_for(customer), json={"quote_id": made["id"]}).json()["code"] == "QUOTE_EXPIRED"
    replacement = call(client, admin, "POST", "/admin/invoices", {**body, "current_quote_id": made["id"], "request_id": str(uuid.uuid4())}, status=201)
    assert replacement["number"] != made["number"]
    assert client.post(path, headers=token_for(customer), json={"quote_id": made["id"]}).json()["code"] == "QUOTE_CHANGED"
    assert client.post(path, headers=token_for(customer), json={"quote_id": replacement["id"]}).status_code == 200
    found = call(client, admin, "GET", f"/admin/invoices?q={made['number']}")
    assert found["items"][0]["id"] == replacement["id"]


def test_billing_code_sequence_is_readable_and_unique():
    values = {billing_code(number) for number in range(1, 5000)}
    assert len(values) == 4999 and all(len(value) == 6 for value in values)
    with pytest.raises(ValueError):
        billing_code(32 ** 5)
