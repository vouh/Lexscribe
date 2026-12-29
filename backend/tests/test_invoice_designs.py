"""Invoice templates, the invoice gate on stages, the client download switch, and returning work for changes."""

import uuid

import pymupdf
import pytest
from sqlalchemy import select

from app.core.config import get_settings
from app.documents import invoice_design
from app.models import Notification
from app.models.enums import OrderStatus, UserRole
from app.models.production import DeliveryVersion, Quote
from app.services import email_outbox
from tests.conftest import make_worker, token_for
from tests.test_admin_invoices import call, no_real_mail, setup  # noqa: F401


def raw(client, user, method, path, body=None):
    return client.request(method, "/api/v1" + path, headers=token_for(user), json=body)


def words(data):
    with pymupdf.open(stream=data, filetype="pdf") as doc:
        return " ".join(" ".join(page.get_text() for page in doc).split())


@pytest.fixture
def finished(client, db):
    """A finished transcript the client has not been given, on an order with no invoice."""
    admin, order, customer, body = setup(db)
    order.status = OrderStatus.DELIVERED
    version = DeliveryVersion(order_id=order.id, version=1, source_hash="x", snapshot={"transcript": []}, artifacts={},
                              pdf=b"%PDF", docx=b"x", approved_by=admin.id)  # fmt: skip
    db.add(version)
    db.commit()
    return admin, order, customer, body, f"/client/orders/{order.id}/deliveries/{version.id}/pdf"


def invoice(client, admin, body, send=True, **changes):
    made = call(client, admin, "POST", "/admin/invoices", {**body, "request_id": str(uuid.uuid4()), **changes}, 201)
    if send:
        call(client, admin, "POST", f"/admin/invoices/{made['id']}/send", {"request_id": str(uuid.uuid4())})
    return made


def pay(db, order):
    quote = db.scalar(select(Quote).where(Quote.order_id == order.id).order_by(Quote.created_at.desc()).limit(1))
    quote.payment_status, order.accepted_quote_id = "paid", quote.id
    from app import audit

    audit.record(db, actor_id=None, action="payment.confirmed", entity_type="quote", entity_id=quote.id, meta={})
    db.commit()


def test_every_starter_draws_and_bad_designs_are_made_safe():
    for starter in invoice_design.STARTERS:
        text = words(invoice_design.render(starter["design"], invoice_design.SAMPLE))
        assert "LexScribe" in text and "$800.00" in text and "L7K4Q2" in text
    messy = {"theme": {"ink": "red;}", "font": "x", "paper": 3}, "blocks": [
        {"type": "script"}, "nope", {"type": "text", "text": "<b>5 & 6</b> {total}", "align": "up"}, {"type": "spacer", "height": "1e9"},
        {"type": "total", "hidden": True}, {"type": "details", "columns": 99, "fields": [{}, "client", "client", "password"]}]}
    safe = invoice_design.clean(messy)
    assert safe["theme"]["ink"] == invoice_design.THEME["ink"]
    assert [b["type"] for b in safe["blocks"]] == ["text", "spacer", "details", "total"]
    assert safe["blocks"][2] == {"id": "s6", "type": "details", "fields": ["client"], "columns": 3}
    assert "<b>5 & 6</b> $800.00" in words(invoice_design.render(messy, invoice_design.SAMPLE))
    assert invoice_design.clean(None)["blocks"][0]["type"] == "total"
    long = {**invoice_design.SAMPLE, "lines": [{"label": "word " * 90, "amount": "1.00"}] * 30}
    with pymupdf.open(stream=invoice_design.render(invoice_design.STARTERS[0]["design"], long), filetype="pdf") as doc:
        assert len(doc) > 1


def test_team_templates_are_saved_changed_made_default_and_deleted(client, db):
    admin, worker = make_worker(db, role=UserRole.ADMIN), make_worker(db)
    listed = call(client, admin, "GET", "/admin/invoices/templates")
    assert len(listed["templates"]) == 5 and listed["default_ref"] == "starter:signature"
    assert listed["templates"][0]["thumbnail"].startswith("data:image/png")
    call(client, worker, "GET", "/admin/invoices/templates", status=403)
    design = {**listed["templates"][2]["design"], "blocks": [{"type": "title", "text": "Fee note"}, {"type": "total"}]}
    saved = call(client, admin, "POST", "/admin/invoices/templates", {"name": "Fee note", "design": design}, 201)
    call(client, admin, "POST", "/admin/invoices/templates", {"name": "fee NOTE", "design": design}, 409)
    call(client, admin, "POST", "/admin/invoices/templates", {"name": "Signature", "design": design}, 409)
    assert call(client, admin, "PUT", f"/admin/invoices/templates/{saved['ref']}", {"name": "Fees", "design": design})["name"] == "Fees"
    assert raw(client, admin, "PUT", "/admin/invoices/templates/default", {"ref": saved["ref"]}).status_code == 204
    assert raw(client, admin, "PUT", "/admin/invoices/templates/default", {"ref": "starter:none"}).status_code == 404
    _, _order, _customer, body = setup(db)
    made = invoice(client, admin, body, send=False)
    assert raw(client, admin, "DELETE", f"/admin/invoices/templates/{saved['ref']}").status_code == 204
    assert call(client, admin, "GET", "/admin/invoices/templates")["default_ref"] == "starter:signature"
    # The invoice kept its own copy of the design.
    assert "Fee note" in words(raw(client, admin, "GET", f"/admin/invoices/{made['id']}/pdf").content)


def test_invoice_lines_design_preview_and_pdf(client, db, monkeypatch):
    admin, order, customer, body = setup(db)
    empty = call(client, admin, "GET", f"/admin/invoices/order/{order.id}")
    assert empty["invoice"] is None and empty["can_replace"] and empty["client_id"] == str(customer.id)
    lines = [{"label": "Transcript", "amount": "100.00"}, {"label": "Rush", "amount": "23.45"}]
    raw_bad = raw(client, admin, "POST", "/admin/invoices", {**body, "lines": [lines[0]]})
    assert raw_bad.status_code == 422
    design = invoice_design.STARTERS[1]["design"]
    pages = call(client, admin, "POST", "/admin/invoices/preview",
                 {"design": design, "order_id": str(order.id), "lines": [*lines, {"label": "", "amount": "NaN"}, {"amount": "abc"}]})["pages"]
    assert len(pages) == 1 and pages[0].startswith("data:image/png;base64,")
    made = invoice(client, admin, body, lines=lines, design=design)
    assert "design" not in made["quote"]["breakdown"]["invoice"]
    again = call(client, admin, "GET", f"/admin/invoices/order/{order.id}")
    assert again["lines"] == lines and again["design"]["theme"]["accent"] == "#d9a441"
    mine = raw(client, customer, "GET", f"/client/orders/{order.id}/invoice/pdf")
    assert mine.headers["content-type"] == "application/pdf"
    text = words(mine.content)
    assert customer.full_name in text and "$23.45" in text and "$123.45" in text and made["number"] in text
    stranger = make_worker(db, role=UserRole.CLIENT)
    assert raw(client, stranger, "GET", f"/client/orders/{order.id}/invoice/pdf").status_code == 404
    delivered = []
    monkeypatch.setattr(get_settings(), "resend_api_key", "fake-provider-key")
    monkeypatch.setattr(email_outbox, "send_email", lambda **kwargs: (delivered.append(kwargs) or {"status": "sent"}))
    assert email_outbox.flush(db) == 1
    assert delivered[0]["attachments"][0]["filename"] == f"{made['number']}.pdf"
    pay(db, order)
    assert "Receipt" in words(raw(client, customer, "GET", f"/client/orders/{order.id}/invoice/pdf").content)


def test_no_invoice_no_payment_stage(client, db, finished):
    admin, order, customer, body, _ = finished
    detail = lambda: call(client, admin, "GET", f"/admin/orders/{order.id}")
    stage = lambda s: raw(client, admin, "PUT", f"/admin/orders/{order.id}/stage", {"stage": s})
    push = lambda: raw(client, admin, "POST", f"/admin/orders/{order.id}/push")
    assert detail()["invoice_sent"] is False
    for reply in (stage("awaiting_payment"), stage("finalised"), push()):
        assert reply.status_code == 409 and reply.json()["code"] == "INVOICE_REQUIRED"
    made = invoice(client, admin, body, send=False)  # Written after the work started, but not sent yet.
    assert stage("awaiting_payment").json()["code"] == "INVOICE_REQUIRED"
    call(client, admin, "POST", f"/admin/invoices/{made['id']}/send", {"request_id": str(uuid.uuid4())})
    assert detail()["invoice_sent"] is True
    assert stage("awaiting_payment").status_code == 200
    assert stage("finalised").json()["code"] == "PAYMENT_REQUIRED"
    # Paying opens the work without anyone pushing it.
    assert call(client, customer, "GET", f"/client/orders/{order.id}")["deliveries"] == []
    pay(db, order)
    seen = call(client, customer, "GET", f"/client/orders/{order.id}")
    assert seen["stage"] == "finalised" and len(seen["deliveries"]) == 1


def test_download_switch(client, db, finished):
    admin, order, customer, body, pdf = finished
    switch = lambda mode: raw(client, admin, "PUT", f"/admin/orders/{order.id}/client-download", {"mode": mode})
    files = lambda: call(client, customer, "GET", f"/client/orders/{order.id}")["deliveries"]
    kinds = lambda: list(db.scalars(select(Notification.kind).where(Notification.user_id == customer.id).order_by(Notification.created_at)))
    assert raw(client, customer, "PUT", f"/admin/orders/{order.id}/client-download", {"mode": "on"}).status_code == 403
    assert switch("maybe").status_code == 422
    assert switch("on").json()["code"] == "INVOICE_REQUIRED"
    db.refresh(order)
    assert order.client_download == "auto"
    made = invoice(client, admin, body)
    call(client, customer, "POST", f"/client/orders/{order.id}/accept-quotation", {"quote_id": made["id"]})
    # On: the client gets it before paying, and still owes the invoice.
    assert switch("on").status_code == 204
    assert len(files()) == 1 and raw(client, customer, "GET", pdf).status_code == 200
    assert kinds()[-1] == "delivery_ready"
    seen = call(client, customer, "GET", f"/client/orders/{order.id}")
    assert seen["stage"] == "awaiting_payment" and seen["quote"]["next_payment"]["payable"]
    # Off: nothing to see, even once it is paid.
    assert switch("off").status_code == 204
    assert files() == [] and raw(client, customer, "GET", pdf).status_code == 409
    before = kinds().count("delivery_ready")
    pay(db, order)
    assert files() == [] and call(client, customer, "GET", "/client/deliveries") == []
    assert kinds().count("delivery_ready") == before
    # Back to normal: paid work opens and the client is told.
    assert switch("auto").status_code == 204
    assert len(files()) == 1 and kinds().count("delivery_ready") == before + 1


def test_client_can_return_work_before_paying_when_it_is_open(client, db, finished):
    admin, order, customer, body, pdf = finished
    invoice(client, admin, body)
    assert raw(client, admin, "POST", f"/admin/orders/{order.id}/push").status_code == 200
    ask = lambda: raw(client, customer, "POST", f"/client/orders/{order.id}/revisions", {"reason": "Page 2 has the wrong name"})
    assert ask().json()["code"] == "NOT_FINALISED"
    assert raw(client, admin, "PUT", f"/admin/orders/{order.id}/client-download", {"mode": "on"}).status_code == 204
    assert ask().status_code in {200, 201}
    asked = call(client, admin, "GET", f"/admin/orders/{order.id}")["revisions"][0]
    assert asked["status"] == "requested" and asked["reason"] == "Page 2 has the wrong name"
    # The version they had stays open while it is corrected, and the order is still payable.
    assert raw(client, customer, "GET", pdf).status_code == 200
