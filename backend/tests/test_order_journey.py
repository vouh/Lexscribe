"""A whole order through the real API: client, admin, worker, admin, client. Only storage, scanner and ffprobe are fakes."""

import json
from datetime import UTC, datetime, timedelta
from io import BytesIO
from types import SimpleNamespace
from urllib.parse import quote

import pymupdf
import pytest
from docx import Document
from sqlalchemy import select

from app.core.config import get_settings
from app.models import Assignment, Notification, PayrollRecord, TranscriptSegment, User
from app.models.enums import UserRole
from app.services import uploads
from tests.conftest import make_worker, token_for
from tests.test_simple_orders import DOCUMENT, simple

WORD = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
NOTES = "Please spell the name Achieng correctly"


class Storage:
    """Keeps objects the way the private bucket does."""

    def __init__(self):
        self.objects = {}

    def generate_presigned_url(self, action, Params, ExpiresIn):
        return f"https://storage.example/{Params['Key']}"

    def get_object(self, Bucket, Key):
        data = self.objects[Key]
        body = BytesIO(data)
        body.iter_chunks = lambda chunk_size: iter([data])
        return {"Body": body, "ContentLength": len(data), "ETag": "e"}

    def copy_object(self, Bucket, Key, CopySource, CopySourceIfMatch):
        self.objects[Key] = self.objects[CopySource["Key"]]


class Body(BytesIO):
    pass


def word(text):
    document, out = Document(), BytesIO()
    document.add_paragraph(text)
    document.add_table(rows=1, cols=2).cell(0, 0).text = "Kept in place"
    document.save(out)
    return out.getvalue()


def scanned_pdf():
    """One page with no text on it at all, as a scanner makes."""
    with pymupdf.open() as pdf:
        pdf.new_page()
        return pdf.tobytes()


@pytest.fixture
def site(client, db, monkeypatch):
    storage = Storage()
    # BytesIO instances take no attributes, so reads go through a subclass that does.
    monkeypatch.setitem(globals(), "BytesIO", Body)
    monkeypatch.setattr(uploads, "_r2_client", lambda: storage)
    monkeypatch.setattr(uploads, "r2_configured", lambda: True)
    monkeypatch.setattr(uploads, "presign_download", lambda key: f"https://storage.example/{key}")
    monkeypatch.setattr(uploads, "require_scanner", lambda: None)

    def scan(chunks):
        return b"VIRUS" not in b"".join(chunks)

    monkeypatch.setattr(uploads, "scan", scan)
    monkeypatch.setattr(
        uploads.subprocess, "run",
        lambda *_a, **_k: SimpleNamespace(stdout=json.dumps({"format": {"duration": "600"}})),
    )  # fmt: skip
    monkeypatch.setattr(get_settings(), "payments_simulated", True)
    people = SimpleNamespace(
        customer=make_worker(db, role=UserRole.CLIENT),
        admin=make_worker(db, role=UserRole.ADMIN),
        transcriber=make_worker(db),
        proofreader=make_worker(db, role=UserRole.PROOFREADER),
    )

    def call(user, method, path, status=200, **kwargs):
        headers = token_for(user) | kwargs.pop("headers", {})
        response = client.request(method, f"/api/v1{path}", headers=headers, **kwargs)
        assert response.status_code == status, f"{method} {path}: {response.status_code} {response.text}"
        return response

    def upload(oid, name, mime, kind, data):
        signed = call(people.customer, "POST", f"/client/orders/{oid}/uploads", 201,
                      json={"filename": name, "mime_type": mime, "size_bytes": len(data), "kind": kind}).json()  # fmt: skip
        storage.objects[signed["url"].removeprefix("https://storage.example/")] = data
        done = call(people.customer, "POST", f"/client/orders/{oid}/uploads/{signed['id']}/complete").json()
        assert done["scan_status"] == "clean"
        return signed["id"]

    def finish(task, name, data, status=200):
        return call(people.proofreader, "PUT", f"/work/{task}/finished", status, content=data,
                    headers={"X-File-Name": quote(name), "Content-Type": "application/octet-stream"})  # fmt: skip

    def told(user):
        db.expire_all()
        return [n.kind for n in db.scalars(select(Notification).where(Notification.user_id == user.id))]

    def order(oid, user=None):
        return call(user or people.customer, "GET", f"/client/orders/{oid}").json()

    return SimpleNamespace(db=db, call=call, upload=upload, finish=finish, told=told, order=order, **vars(people))


def due():
    return (datetime.now(UTC) + timedelta(days=2)).isoformat()


def place(site, **changes):
    return site.call(site.customer, "POST", "/client/orders", 201, json=simple(reference_notes=NOTES, **changes)).json()["id"]


def quote_and_pay(site, oid):
    if site.order(oid)["quote"] is None:
        site.call(site.admin, "POST", f"/admin/orders/{oid}/quote", json={"amount": "40", "reason": "Agreed price"})
    quote_id = site.order(oid)["quote"]["id"]
    site.call(site.customer, "POST", f"/client/orders/{oid}/accept-quotation", json={"quote_id": quote_id})
    site.call(site.customer, "POST", f"/client/orders/{oid}/simulate-payment", 204)


def test_document_order_from_client_to_worker_and_back(site):
    call, c, a, w = site.call, site.customer, site.admin, site.proofreader
    source, corrected = word("Achieng recieved it."), word("Achieng received it.")
    oid = place(site, **DOCUMENT)
    media = site.upload(oid, "letter.docx", WORD, "transcript", source)
    start = f"/admin/orders/{oid}/start"
    job = {"due_at": due(), "worker_id": str(w.id), "estimated_pay": "18", "pay_currency": "USD"}
    call(a, "POST", start, 409, json=job)  # not paid
    quote_and_pay(site, oid)
    # The admin can read the client's file before starting the work.
    assert call(a, "GET", f"/client/orders/{oid}/uploads/{media}/view").content == source

    choices = call(a, "GET", start).json()
    assert choices["role"] == "proofreader" and choices["document_work"]
    assert str(w.id) in {person["id"] for person in choices["workers"]}
    # A worker who can't take it leaves the order exactly as it was.
    weak = make_worker(site.db, role=UserRole.PROOFREADER, transcript_types=[])
    refused = call(a, "POST", start, 422, json=job | {"worker_id": str(weak.id)})
    assert refused.json()["reasons"] and site.order(oid)["status"] == "order_received"
    task = call(a, "POST", start, 201, json=job).json()["task_id"]
    assert "order_in_production" in site.told(c) and "task_offered" in site.told(w)

    # Nothing opens before the worker starts, and never for someone else.
    call(w, "GET", f"/work/{task}", 400)
    call(w, "POST", f"/worker/assignments/{task}/accept")
    call(site.transcriber, "GET", f"/work/{task}", 404)
    call(c, "GET", f"/work/{task}", 403)
    brief = call(w, "GET", f"/work/{task}").json()
    assert brief["document_work"] and brief["can_edit"] and brief["client_notes"] == NOTES
    assert call(w, "GET", f"/work/{task}/originals/{brief['originals'][0]['id']}").content == source
    assert call(w, "GET", "/worker/tasks").json()[0]["document_work"]

    call(w, "POST", f"/work/{task}/submit", 400, json={"checked": True})  # nothing uploaded
    for name, data in (("a.txt", b"x"), ("a.docx", b"not word"), ("a.pdf", b"not pdf"), ("a.docx", b"VIRUS"), ("a.pdf", b"")):
        site.finish(task, name, data, 400)
    site.finish(task, "first try.docx", word("Half done"))
    call(w, "POST", f"/work/{task}/submit", 400, json={"checked": False})
    call(w, "POST", f"/work/{task}/submit", json={"checked": True})
    site.finish(task, "late.docx", corrected, 409)  # locked while the admin checks it
    assert "document_submitted" in site.told(a) and site.order(oid)["stage"] == "qa"

    # The admin sends it back with a reason, and the worker sees it.
    rows = {row["id"]: row for row in call(a, "GET", "/admin/qa-tasks").json()}
    assert rows[task]["document_work"] and rows[task]["can_finalize"]
    call(a, "GET", f"/admin/qa-tasks/{task}")
    call(a, "POST", f"/admin/tasks/{task}/finalize", json={"approve": False, "note": "Finish page two"})
    assert call(w, "GET", f"/work/{task}").json()["return_note"] == "Finish page two"
    assert "rework_required" in site.told(w)
    site.finish(task, "final.docx", corrected)
    call(w, "POST", f"/work/{task}/submit", json={"checked": True})
    assert call(a, "GET", f"/work/{task}/finished/docx").content == corrected

    # One click approves it and sends it. The client pays the rest, then gets that exact file.
    call(a, "POST", f"/admin/tasks/{task}/finalize", json={"approve": True, "push": True})
    order = site.order(oid)
    version = call(a, "GET", f"/admin/orders/{oid}").json()["deliveries"][0]
    # Until the client pays, their own page doesn't list it.
    assert order["stage"] == "awaiting_payment" and not order["deliveries"] and version["formats"] == ["docx"]
    path = f"/client/orders/{oid}/deliveries/{version['id']}"
    call(c, "GET", f"{path}/docx", 409)
    call(c, "POST", f"/client/orders/{oid}/simulate-payment", 204)
    assert site.order(oid)["stage"] == "finalised"
    assert call(c, "GET", f"{path}/docx").content == corrected
    call(c, "GET", f"{path}/pdf", 404)
    listed = call(c, "GET", "/client/deliveries").json()[0]
    assert listed["formats"] == ["docx"] and listed["transcript"] == []
    assert float(site.db.scalar(select(PayrollRecord.calculated_amount))) == 18

    # A correction goes back to the same worker, who is told, and the client keeps the old version meanwhile.
    asked = call(c, "POST", f"/client/orders/{oid}/revisions", 201, json={"reason": "The date on page one is wrong."})
    call(a, "POST", f"/admin/revisions/{asked.json()['id']}/decide", json={"approve": True, "notes": "Agreed, fix it"})
    assert "task_reopened" in site.told(w)
    assert call(w, "GET", f"/work/{task}").json()["revision"]["reason"] == "The date on page one is wrong."
    assert call(c, "GET", f"{path}/docx").content == corrected
    second = word("Achieng received it on 4 May.")
    site.finish(task, "final.docx", second)
    call(w, "POST", f"/work/{task}/submit", json={"checked": True})
    call(a, "POST", f"/admin/tasks/{task}/finalize", json={"approve": True, "push": True})
    newest = site.order(oid)["deliveries"][0]
    assert newest["version"] == 2
    assert call(c, "GET", f"/client/orders/{oid}/deliveries/{newest['id']}/docx").content == second
    assert len(list(site.db.scalars(select(PayrollRecord)))) == 1
    assert "Document in quality review" in {row["label"] for row in site.order(oid)["timeline"]}


def test_scanned_pdf_without_text_can_be_worked_on(site):
    source = scanned_pdf()
    oid = place(site, **DOCUMENT)
    site.upload(oid, "scan.pdf", "application/pdf", "transcript", source)
    quote_and_pay(site, oid)
    task = site.call(site.admin, "POST", f"/admin/orders/{oid}/start", 201,
                     json={"due_at": due(), "worker_id": str(site.proofreader.id), "estimated_pay": "5"}).json()["task_id"]  # fmt: skip
    assert site.db.scalar(select(TranscriptSegment.id)) is None
    site.call(site.proofreader, "POST", f"/worker/assignments/{task}/accept")
    site.finish(task, "scan.pdf", source)
    site.finish(task, "scan.docx", word("Typed out"))
    site.call(site.proofreader, "DELETE", f"/work/{task}/finished/docx")
    site.finish(task, "scan.docx", word("Typed out again"))
    site.call(site.proofreader, "POST", f"/work/{task}/submit", json={"checked": True})
    site.call(site.admin, "POST", f"/admin/tasks/{task}/finalize", json={"approve": True})
    # Approving alone keeps it from the client until it is pushed.
    assert not site.order(oid)["deliveries"]
    site.call(site.admin, "POST", f"/admin/orders/{oid}/push")
    site.call(site.customer, "POST", f"/client/orders/{oid}/simulate-payment", 204)
    assert site.order(oid)["deliveries"][0]["formats"] == ["pdf", "docx"]


def test_audio_order_from_client_to_workers_and_back(site):
    call, c, a, t, p = site.call, site.customer, site.admin, site.transcriber, site.proofreader
    oid = place(site)
    media = site.upload(oid, "meeting.mp3", "audio/mpeg", "recording", b"ID3 sound")
    quote_and_pay(site, oid)
    assert call(a, "GET", f"/client/orders/{oid}/uploads/{media}/play").json()["url"].startswith("https://storage.example/")
    # Left open: a worker claims it and the admin says yes.
    started = call(a, "POST", f"/admin/orders/{oid}/start", 201, json={"due_at": due(), "estimated_pay": "20"}).json()
    task = started["task_id"]
    assert started["role"] == "transcriber"
    call(t, "POST", f"/worker/tasks/{task}/claim")
    call(a, "POST", f"/admin/tasks/{task}/claims/{t.id}/approve")
    call(t, "POST", f"/worker/assignments/{task}/accept")
    brief = call(t, "GET", f"/work/{task}").json()
    assert brief["client_notes"] == NOTES and not brief["document_work"] and not brief["can_edit"]
    call(t, "PUT", f"/work/{task}/finished", 409, content=word("No"), headers={"X-File-Name": "a.docx"})

    speaker = call(t, "POST", f"/worker/assignments/{task}/speakers", 201, json={"label": "A", "display_name": "Achieng"}).json()
    segment = call(t, "POST", f"/worker/assignments/{task}/segments", 201, json={
        "speaker_id": speaker["id"], "start_ms": 0, "end_ms": 600000, "text": "The meeting started at nine."}).json()["segment"]  # fmt: skip
    call(t, "PATCH", f"/worker/segments/{segment['id']}", json={"version": segment["version"], "verified": True})
    call(t, "POST", f"/worker/assignments/{task}/submit", json={"verification_declared": True, "gaps_confirmed": True})
    review = site.db.scalar(select(Assignment).where(Assignment.role == "proofreader"))
    call(p, "POST", f"/worker/tasks/{review.id}/claim")
    call(a, "POST", f"/admin/tasks/{review.id}/claims/{p.id}/approve")
    call(p, "POST", f"/worker/assignments/{review.id}/accept")
    score = {"accuracy": 100, "formatting": 100, "verification": 100, "first_pass": 100, "approve": True, "gaps_confirmed": True}
    call(p, "POST", f"/worker/assignments/{review.id}/qa-review", 201, json=score)
    call(a, "POST", f"/admin/tasks/{review.id}/finalize", json={"approve": True, "push": True})
    call(c, "POST", f"/client/orders/{oid}/simulate-payment", 204)
    version = site.order(oid)["deliveries"][0]
    assert version["formats"] == ["pdf", "docx"]
    for kind, magic in (("pdf", b"%PDF"), ("docx", b"PK")):
        assert call(c, "GET", f"/client/orders/{oid}/deliveries/{version['id']}/{kind}").content.startswith(magic)
    assert len(list(site.db.scalars(select(PayrollRecord)))) == 2
    assert site.db.get(User, c.id)
