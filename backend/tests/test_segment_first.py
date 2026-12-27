"""Segment-first transcription: skeleton, then AI words, then coverage; and the emailed final copy."""

import base64
from types import SimpleNamespace

import pytest
from sqlalchemy import func, select

from app.core.adapters.transcription import DraftWord
from app.core.config import get_settings
from app.models import AuditLog, EmailOutbox, Order, Speaker, TranscriptSegment
from app.models.enums import AssignmentStatus, OrderStatus, UserRole
from app.models.production import DeliveryVersion
from app.services import email_outbox, uploads
from app.validation.coverage import coverage_gaps
from tests.conftest import make_assignment, make_order, make_segments, make_worker, token_for
from tests.test_production_e2e import paid, post, setup_order


def seg(start, end):
    return SimpleNamespace(start_ms=start, end_ms=end)


def test_coverage_reports_only_long_uncovered_stretches():
    parts = [seg(0, 5000), seg(8000, 20000), seg(40000, 50000)]
    assert coverage_gaps(parts, 55000) == [{"start_ms": 20000, "end_ms": 40000}]
    assert coverage_gaps(parts, 70000)[-1] == {"start_ms": 50000, "end_ms": 70000}
    assert coverage_gaps([], 30000) == [{"start_ms": 0, "end_ms": 30000}] and coverage_gaps([], 0) == []


def test_ai_waits_for_segments_with_speakers(client, db):
    worker = make_worker(db)
    order = make_order(db, status=OrderStatus.DRAFT_IN_PROGRESS, ai_authorized=True, external_ai_authorized=True)
    task = make_assignment(db, worker, order, status=AssignmentStatus.IN_PROGRESS)
    run = lambda: client.post(f"/api/v1/worker/tasks/{task.id}/transcribe", headers=token_for(worker),
                              json={"model_key": "assemblyai-universal"}).json()  # fmt: skip
    assert run()["code"] == "SEGMENTS_REQUIRED"
    db.add(TranscriptSegment(order_id=order.id, segment_index=0, start_ms=0, end_ms=9000, text="", source="manual"))
    db.commit()
    assert run()["code"] == "SPEAKERS_REQUIRED"


def test_gaps_must_be_confirmed_and_speakers_chosen_before_submitting(client, db):
    worker = make_worker(db)
    order = make_order(db, status=OrderStatus.DRAFT_IN_PROGRESS)
    task = make_assignment(db, worker, order, status=AssignmentStatus.IN_PROGRESS)
    (row,) = make_segments(db, order, [("Good morning.", None)])
    client.patch(f"/api/v1/worker/segments/{row.id}", json={"version": 1, "verified": True}, headers=token_for(worker))
    submit = lambda **extra: client.post(f"/api/v1/worker/assignments/{task.id}/submit", headers=token_for(worker),
                                         json={"verification_declared": True, **extra})  # fmt: skip
    assert submit().json()["code"] == "COVERAGE_UNCONFIRMED"
    speaker, row.speaker_id = row.speaker_id, None
    db.commit()
    assert "speaker" in submit(gaps_confirmed=True).json()["detail"]
    row.speaker_id = speaker
    db.commit()
    assert submit(gaps_confirmed=True).status_code == 200


def test_ai_words_fill_the_workers_segments(db):
    from app.ai.pipeline import fill_timeline
    from app.core.adapters.transcription import DraftResult

    make_worker(db)
    order = make_order(db)
    judge, witness = (Speaker(order_id=order.id, label=x, display_name=n) for x, n in (("A", "THE COURT"), ("B", "MS. LEE")))
    db.add_all([judge, witness])
    db.flush()
    rows = [TranscriptSegment(order_id=order.id, segment_index=i, start_ms=s, end_ms=e, speaker_id=p.id, text="", source="manual")
            for i, (s, e, p) in enumerate([(0, 5000, judge), (5000, 10000, witness)])]  # fmt: skip
    db.add_all(rows)
    db.commit()
    word = lambda start, voice, text: DraftWord(start, start + 400, voice, text, 0.9)
    # The AI letters are the other way round from the worker's: B is the judge here.
    words = [word(100, "B", "Good"), word(600, "B", "morning."), word(5200, "A", "Thank"), word(5700, "A", "you."),
             word(12000, "A", "One"), word(12500, "A", "more"), word(13000, "A", "thing.")]  # fmt: skip
    fill_timeline(db, order.id, rows, DraftResult(model="test", segments=[], words=words))
    db.commit()
    saved = list(db.scalars(select(TranscriptSegment).order_by(TranscriptSegment.start_ms)))
    assert [s.text for s in saved] == ["Good morning.", "Thank you.", "One more thing."]
    assert [s.speaker_id for s in saved] == [judge.id, witness.id, witness.id]
    assert [s.flagged for s in saved] == [False, False, True]
    assert db.scalar(select(func.count()).select_from(Speaker)) == 2


@pytest.fixture
def finished(client, db, monkeypatch):
    customer, admin, oid = setup_order(client, db)
    customer.email = "client@lawfirm.org"
    order = db.get(Order, oid)
    order.status = OrderStatus.DELIVERED
    version = DeliveryVersion(order_id=oid, version=1, source_hash="x", snapshot={"transcript": []}, artifacts={},
                              pdf=b"%PDF", docx=b"word", approved_by=admin.id)  # fmt: skip
    db.add(version)
    db.commit()
    monkeypatch.setattr(uploads, "scan", lambda chunks: b"virus" not in b"".join(chunks))
    monkeypatch.setattr(get_settings(), "resend_api_key", "test-only")
    sent = []
    monkeypatch.setattr(email_outbox, "send_email", lambda **kw: sent.append(kw) or {"status": "sent"})
    from app.services import notify

    monkeypatch.setattr(notify, "dispatch", lambda messages: None)
    monkeypatch.setattr("app.workers.notifications.flush_email_outbox.apply_async", lambda **kw: None)
    return SimpleNamespace(customer=customer, admin=admin, order=order, version=version, sent=sent)


def attach(client, f, name, data, user=None):
    return client.post(f"/api/v1/admin/orders/{f.order.id}/deliveries/{f.version.id}/attachments", content=data,
                       headers={**token_for(user or f.admin), "X-File-Name": name})  # fmt: skip


def finals(db):
    return [r for r in db.scalars(select(EmailOutbox)) if r.payload.get("delivery_id") and r.sent_at is None]


def test_attachments_are_checked_and_follow_the_transcript(client, db, finished):
    f = finished
    assert attach(client, f, "exhibit.pdf", b"x", f.customer).status_code == 403
    assert attach(client, f, "run.exe", b"x").json()["code"] == "FILE_TYPE"
    assert attach(client, f, "bad.pdf", b"virus").json()["code"] == "FILE_INFECTED"
    assert attach(client, f, "big.pdf", b"x" * (10 * 1024 * 1024 + 1)).json()["code"] == "FILE_TOO_LARGE"
    added = attach(client, f, "..%2FExhibit%20%C3%A9.PDF", b"exhibit").json()["attachments"]
    assert [a["name"] for a in added] == ["Exhibit é.PDF"]
    assert attach(client, f, "exhibit%20%C3%A9.pdf", b"again").status_code == 409
    path = f"/api/v1/client/orders/{f.order.id}/deliveries/{f.version.id}/attachments/{added[0]['id']}"
    remove = path.replace("/client/", "/admin/")
    assert client.get(path, headers=token_for(f.customer)).status_code == 404
    paid(db, f.order.id)
    post(client, f.admin, f"/admin/orders/{f.order.id}/push")
    got = client.get(path, headers=token_for(f.customer))
    assert got.status_code == 200 and got.content == b"exhibit"
    stranger = make_worker(db, role=UserRole.CLIENT)
    assert client.get(path, headers=token_for(stranger)).status_code in {403, 404}
    assert client.delete(remove, headers=token_for(f.admin)).json()["code"] == "ALREADY_PUSHED"


def test_attachment_can_be_removed_before_the_push(client, db, finished):
    f = finished
    added = attach(client, f, "exhibit.pdf", b"exhibit").json()["attachments"][0]
    path = f"/api/v1/admin/orders/{f.order.id}/deliveries/{f.version.id}/attachments/{added['id']}"
    assert client.delete(path, headers=token_for(f.admin)).json()["attachments"] == []


def test_final_copy_is_emailed_once_paid_with_every_file(client, db, finished):
    f = finished
    again = f"/api/v1/admin/orders/{f.order.id}/email-final"
    attach(client, f, "exhibit.pdf", b"exhibit")
    post(client, f.admin, f"/admin/orders/{f.order.id}/push")
    # Unpaid: nothing with files may leave.
    assert finals(db) == [] and client.post(again, headers=token_for(f.admin)).json()["code"] == "NOT_FINALISED"
    from app import audit
    from app.services import stages

    paid(db, f.order.id)
    audit.record(db, actor_id=None, action="payment.confirmed", entity_type="quote",
                 entity_id=stages.quote_for(db, f.order).id, meta={})  # fmt: skip
    db.commit()
    assert len(finals(db)) == 1
    email_outbox.flush(db)
    mail = [m for m in f.sent if m["template"] == "final_copy"]
    assert len(mail) == 1 and mail[0]["to_email"] == "client@lawfirm.org"
    files = {a["filename"]: base64.b64decode(a["content"]) for a in mail[0]["attachments"]}
    ref = f.order.reference
    assert files == {f"{ref}-v1.pdf": b"%PDF", f"{ref}-v1.docx": b"word", "exhibit.pdf": b"exhibit"}
    assert f.version.emailed_at is not None
    assert client.post(again, headers=token_for(f.customer)).status_code == 403
    assert client.post(again, headers=token_for(f.admin)).status_code == 200 and len(finals(db)) == 1
    assert db.scalar(select(AuditLog.id).where(AuditLog.action == "delivery.emailed"))
    # Taken back before it left: the queued email is dropped.
    f.version.pushed_at = None
    db.commit()
    email_outbox.flush(db)
    assert finals(db) == [] and len([m for m in f.sent if m["template"] == "final_copy"]) == 1


def test_oversized_final_copy_is_announced_without_files(client, db, finished, monkeypatch):
    from app.services import final_copy

    f = finished
    monkeypatch.setattr(final_copy, "MAX_EMAIL", 3)
    paid(db, f.order.id)
    post(client, f.admin, f"/admin/orders/{f.order.id}/push")
    email_outbox.flush(db)
    mail = next(m for m in f.sent if m["template"] == "final_copy")
    assert "attachments" not in mail and "too large" in mail["text"]
