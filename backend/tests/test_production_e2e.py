"""Complete production flow with real persistence and mocked external payment/storage boundaries."""

import uuid
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from types import SimpleNamespace

import pytest
from sqlalchemy import select

from app.models import MediaFile, OperationalSetting, Order, PayrollRecord, TranscriptSegment
from app.models.assignments import QaReview
from app.models.enums import MediaKind, OrderStatus, PayrollStatus, ScanStatus, UserRole
from app.models.production import DeliveryVersion, FormatReport, PaymentEvent, Quote, RevisionRequest
from app.payments.checkout import apply_paid_session
from tests.conftest import make_worker, token_for


def test_admin_redaction_review_keeps_original_and_rejects_stale_source(client, db):
    from app.models.enums import AssignmentStatus
    from tests.conftest import make_assignment, make_order, make_segments

    worker = make_worker(db)
    admin = make_worker(db, role=UserRole.ADMIN)
    order = make_order(
        db, redacted_copy_required=True, redaction_policy_approved=True, redaction_categories=["SSN"]
    )
    assignment = make_assignment(db, worker, order, status=AssignmentStatus.IN_PROGRESS)
    segment = make_segments(db, order, [("My number is {{SENS:SSN}}123-45-6789{{/SENS}}.", 1)])[0]
    original = segment.text
    post(client, worker, f"/worker/assignments/{assignment.id}/redaction/request")
    path = f"/admin/redactions/{assignment.id}/decide"
    assert (
        client.post(
            "/api/v1" + path,
            json={"approve": True, "notes": "Approved by counsel"},
            headers=token_for(worker),
        ).status_code
        == 403
    )
    queue = client.get("/api/v1/admin/redactions", headers=token_for(admin))
    assert queue.status_code == 200 and queue.json()[0]["source_current"]
    assert queue.json()[0]["entries"][0]["value"] == "123-45-6789"
    approved = post(client, admin, path, {"approve": True, "notes": "Approved by filing counsel"})
    assert "XXXXXXXXXXX" in approved["request"]["redacted_text"]
    assert "123-45-6789" not in approved["request"]["redacted_text"]
    assert segment.text == original
    segment.text = "Updated " + original
    db.commit()
    post(client, worker, f"/worker/assignments/{assignment.id}/redaction/request")
    segment.text = "Changed again " + original
    db.commit()
    result = client.post(
        "/api/v1" + path,
        json={"approve": True, "notes": "Approved by filing counsel"},
        headers=token_for(admin),
    )
    assert result.status_code == 409 and "changed" in result.text.lower()


@pytest.mark.parametrize("format", ["texas-ufm", "federal", "plain-verbatim"])
def test_public_samples_are_fictional_watermarked_and_redacted(client, format):
    import pymupdf

    response = client.get(f"/api/v1/public/samples/{format}.pdf")
    assert response.status_code == 200, response.text
    with pymupdf.open(stream=response.content, filetype="pdf") as pdf:
        assert all("SAMPLE - FICTIONAL - NOT FOR FILING" in page.get_text() for page in pdf)
        text = "\n".join(page.get_text() for page in pdf)
        assert "12345678" not in text and "XXXXXXXX" in text


def test_worker_agreement_is_versioned_and_admin_qualifies_formats(client, db):
    from app.models import ResourceNote, WorkerProfile

    admin = make_worker(db, role=UserRole.ADMIN)
    worker = make_worker(db, eligible=False)
    assert client.get("/api/v1/worker/confidentiality-agreement", headers=token_for(worker)).json() is None
    note = ResourceNote(
        title="Approved test agreement",
        body="Test agreement approved by the business.",
        category="nda",
        is_published=True,
        created_by=admin.id,
    )
    db.add(note)
    db.commit()
    agreement = client.get("/api/v1/worker/confidentiality-agreement", headers=token_for(worker)).json()
    payload = {"resource_id": str(note.id), "version": agreement["version"], "accepted": True}
    note.body += " Updated."
    db.commit()
    assert (
        client.post(
            "/api/v1/worker/confidentiality-agreement", headers=token_for(worker), json=payload
        ).status_code
        == 409
    )
    latest = client.get("/api/v1/worker/confidentiality-agreement", headers=token_for(worker)).json()
    payload["version"] = latest["version"]
    post(client, worker, "/worker/confidentiality-agreement", payload)
    assert db.get(WorkerProfile, worker.id).nda_signed_at is not None
    path = f"/api/v1/admin/workers/{worker.id}/qualification"
    qualification = {
        "verification_status": "verified",
        "clearance_level": "confidential",
        "jurisdictions": ["Texas"],
        "transcript_types": ["federal"],
        "review_notes": "Training evidence reviewed",
    }
    assert client.put(path, headers=token_for(worker), json=qualification).status_code == 403
    response = client.put(path, headers=token_for(admin), json=qualification)
    assert response.status_code == 200, response.text
    assert db.get(WorkerProfile, worker.id).transcript_types == ["federal"]
    readiness = client.get("/api/v1/admin/production-readiness", headers=token_for(admin))
    assert readiness.status_code == 200, readiness.text
    assert readiness.json()["automatic_deletion_enabled"] is False


def test_rule_onboarding_bank_matches_editor_rules_and_is_idempotent(client, db):
    from app.models.assessments import McqAssessmentSet, McqQuestion
    from app.rules.loader import load_spec

    admin = make_worker(db, role=UserRole.ADMIN)
    first = post(client, admin, "/admin/assessments/from-rules", status=201)
    second = post(client, admin, "/admin/assessments/from-rules", status=201)
    assert first["id"] == second["id"] and not second["created"]
    bank = db.get(McqAssessmentSet, uuid.UUID(first["id"]))
    questions = list(db.scalars(select(McqQuestion).where(McqQuestion.assessment_set_id == bank.id)))
    assert sum(q.marks for q in questions) == 100 and not bank.is_active
    assert load_spec("federal")["rules"]["worker_guidance"][1] in bank.instructions
    for question in questions:
        assert any(option["key"] == question.correct_option_key for option in question.options)


def test_checkout_needs_verified_duration_and_requote_uses_measured_duration(client, db):
    from app.core.errors import Conflict
    from app.services.intake import require_recordings

    customer, admin, oid = setup_order(client, db)
    response = client.post(f"/api/v1/client/orders/{oid}/checkout", headers=token_for(customer))
    assert response.status_code == 409 and "MEDIA_NOT_READY" in response.text
    scanned(db, oid)
    media = db.scalar(select(MediaFile).where(MediaFile.order_id == oid))
    media.duration_seconds = 1200
    db.commit()
    with pytest.raises(Conflict, match="duration"):
        require_recordings(db, db.get(Order, oid))
    quote = post(
        client,
        admin,
        f"/admin/orders/{oid}/quote",
        {"amount": "35", "reason": "Longer verified source audio"},
    )
    assert quote["breakdown"]["audio_seconds"] == 1200
    require_recordings(db, db.get(Order, oid))


def test_unpaid_requote_expires_old_checkout_and_preserves_quote_history(client, db, monkeypatch):
    from app.payments import checkout as payments

    customer, admin, oid = setup_order(client, db)
    old = db.scalar(select(Quote).where(Quote.order_id == oid))
    old.checkout_session_id = "cs_unpaid"
    old.accepted_at = datetime.now(UTC)
    db.get(Order, oid).accepted_quote_id = old.id
    db.commit()
    expired = []
    sessions = SimpleNamespace(
        retrieve=lambda _: SimpleNamespace(status="open"), expire=lambda sid: expired.append(sid)
    )
    monkeypatch.setattr(
        payments,
        "stripe_client",
        lambda: SimpleNamespace(v1=SimpleNamespace(checkout=SimpleNamespace(sessions=sessions))),
    )
    replacement = post(
        client,
        admin,
        f"/admin/orders/{oid}/quote",
        {"amount": "40.00", "reason": "Approved revised source requirements"},
    )
    assert expired == ["cs_unpaid"] and old.payment_status == "superseded"
    latest = client.get(f"/api/v1/client/orders/{oid}", headers=token_for(customer)).json()["quote"]
    assert latest["id"] == replacement["id"]
    assert len(list(db.scalars(select(Quote).where(Quote.order_id == oid)))) == 2


def test_discarding_unpaid_upload_retains_storage_evidence_and_allows_replacement(client, db):
    customer, _admin, oid = setup_order(client, db, accept=False)
    scanned(db, oid)
    media = db.scalar(select(MediaFile).where(MediaFile.order_id == oid))
    key = media.r2_key
    result = client.delete(f"/api/v1/client/orders/{oid}/uploads/{media.id}", headers=token_for(customer))
    assert result.status_code == 200 and result.json()["discarded"]
    assert media.kind == MediaKind.DISCARDED_UPLOAD and media.r2_key == key
    current = client.get(f"/api/v1/client/orders/{oid}", headers=token_for(customer)).json()
    assert current["media"] == []
    assert (
        client.post(f"/api/v1/client/orders/{oid}/checkout", headers=token_for(customer)).status_code == 409
    )


def test_earnings_separate_currencies_and_exclude_credited_payable_amount(db):
    from app.models.enums import AssignmentRole
    from app.services.earnings import earnings_for
    from app.services.wallets import credit_payroll_record
    from tests.conftest import make_order

    worker = make_worker(db)
    order = make_order(db)
    rows = []
    for currency, amount in [("USD", 100), ("KES", 200)]:
        row = PayrollRecord(
            order_id=order.id,
            worker_id=worker.id,
            role=AssignmentRole.TRANSCRIBER,
            currency=currency,
            base_amount=amount,
            surcharge_amount=0,
            share_pct=0,
            calculated_amount=amount,
            retained_amount=amount * Decimal(".05"),
            retention_release_at=datetime.now(UTC) + timedelta(days=7),
            status=PayrollStatus.HELD,
        )
        db.add(row)
        rows.append(row)
    db.commit()
    credit_payroll_record(db, admin=None, record_id=rows[0].id)
    result = earnings_for(db, worker)
    totals = {summary.currency: summary for summary in result.summaries}
    assert totals["USD"].paid == 95 and totals["USD"].payable == 0 and totals["USD"].held == 5
    assert totals["KES"].this_month == 200 and totals["KES"].payable == 190


def test_numbered_exports_share_rule_geometry_and_keep_all_line_numbers(db):
    from io import BytesIO

    import pymupdf
    from docx import Document

    from app.documents.export import export_docx, export_pdf
    from app.documents.layout import layout_html, paginate
    from tests.conftest import make_order, make_segments

    order = make_order(db)
    segments = make_segments(db, order, [("The court is on the record.", 1)])
    layout = paginate(order, segments, {})
    assert layout["font_size_pt"] == 12 and layout["line_height_pt"] == 24
    assert "font-size:12pt;line-height:24pt" in layout_html(layout, order.reference)
    document = Document(BytesIO(export_docx(layout, order.reference)))
    assert document.styles["Normal"].font.size.pt == 12
    assert document.styles["Normal"].paragraph_format.line_spacing.pt == 24
    assert any(p.text.startswith("25  ") for p in document.paragraphs)
    with pymupdf.open(stream=export_pdf(layout, order.reference), filetype="pdf") as pdf:
        page = pdf[len(layout["front"])]
        assert [int(s) for s in page.get_text().splitlines() if s.isdigit()] == list(range(1, 26))
        spans = [
            span
            for block in page.get_text("dict")["blocks"]
            for line in block.get("lines", [])
            for span in line["spans"]
        ]
        assert any(
            "The court" in span["text"].replace("\u00a0", " ") and span["size"] == 12 for span in spans
        )


def body(**changes):
    result = {
        "client_name": "Example Client",
        "contact_email": "client@example.com",
        "billing_contact": "Client Billing",
        "matter_name": "Test matter",
        "transcript_type": "texas_ufm",
        "proceeding_type": "hearing",
        "verbatim_mode": "true",
        "case_type": "civil",
        "filed_public": False,
        "redacted_copy_required": False,
        "redaction_decision_maker": "Client Attorney",
        "audio_seconds": 600,
        "file_count": 1,
        "speakers": 2,
        "audio_quality": "good",
        "delivery_tier": "standard",
        "confidentiality_accepted": True,
    }
    result.update(changes)
    return result


def setup_order(client, db, *, accept=True, **changes):
    customer = make_worker(db, role=UserRole.CLIENT)
    admin = make_worker(db, role=UserRole.SUPER_ADMIN)
    db.add(OperationalSetting(key="client_rate_per_audio_minute", value="1.50", updated_by=admin.id))
    db.commit()
    r = client.post("/api/v1/client/orders", json=body(**changes), headers=token_for(customer))
    assert r.status_code == 201, r.text
    # Payment tests start from an administrator-reviewed quote, never an estimate.
    quoted = client.post(f"/api/v1/admin/orders/{r.json()['id']}/quote", json={"amount": "15.00", "reason": "Reviewed test order"}, headers=token_for(admin))
    assert quoted.status_code == 200, quoted.text
    if accept:
        accepted = client.post(f"/api/v1/client/orders/{r.json()['id']}/accept-quotation", json={"quote_id": quoted.json()["id"]}, headers=token_for(customer))
        assert accepted.status_code == 200, accepted.text
    return customer, admin, uuid.UUID(r.json()["id"])


def paid(db, oid):
    q = db.scalar(select(Quote).where(Quote.order_id == oid))
    q.checkout_session_id = "cs_test"
    q.accepted_at = datetime.now(UTC)
    db.get(Order, oid).accepted_quote_id = q.id
    db.commit()
    event = {
        "id": "evt_test",
        "type": "checkout.session.completed",
        "data": {
            "object": {
                "id": "cs_test",
                "payment_status": "paid",
                "amount_total": int(q.amount * 100),
                "currency": "usd",
                "metadata": {"quote_id": str(q.id)},
                "payment_intent": "pi_test",
            }
        },
    }
    apply_paid_session(db, event)
    apply_paid_session(db, event)
    assert len(list(db.scalars(select(PaymentEvent)))) == 1


def scanned(db, oid):
    db.add(
        MediaFile(
            order_id=oid,
            r2_key=f"orders/{oid}/original/audio.mp3",
            kind=MediaKind.ORIGINAL,
            mime_type="audio/mpeg",
            size_bytes=1000,
            duration_seconds=600,
            checksum="server-computed-checksum",
            scan_status=ScanStatus.CLEAN,
        )
    )
    db.commit()


def post(client, user, path, data=None, status=200):
    r = client.post("/api/v1" + path, headers=token_for(user), **({"json": data} if data is not None else {}))
    assert r.status_code == status, r.text
    return r.json()


def test_intake_payment_assignment_qa_frozen_delivery_and_revision(client, db):
    customer, admin, oid = setup_order(client, db)
    assert (
        client.post(f"/api/v1/admin/orders/{oid}/approve-intake", headers=token_for(admin)).status_code == 409
    )
    paid(db, oid)
    assert (
        client.post(f"/api/v1/admin/orders/{oid}/approve-intake", headers=token_for(admin)).status_code == 409
    )
    scanned(db, oid)
    post(client, admin, f"/admin/orders/{oid}/approve-intake")
    transcriber = make_worker(db)
    reviewer = make_worker(db, role=UserRole.PROOFREADER)
    due = (datetime.now(UTC) + timedelta(days=2)).isoformat()
    task = post(
        client,
        admin,
        "/admin/tasks",
        {
            "order_id": str(oid),
            "role": "transcriber",
            "worker_id": str(transcriber.id),
            "due_at": due,
            "estimated_pay": "20.00",
        },
        status=201,
    )
    tid = task["id"]
    post(client, transcriber, f"/worker/assignments/{tid}/accept")
    speaker = post(client, transcriber, f"/worker/assignments/{tid}/speakers",
                   {"label": "A", "display_name": "THE COURT"}, status=201)  # fmt: skip
    segment = post(
        client,
        transcriber,
        f"/worker/assignments/{tid}/segments",
        {"speaker_id": speaker["id"], "start_ms": 0, "end_ms": 10000, "text": "The court is on the record."},
        status=201,
    )["segment"]
    r = client.patch(
        f"/api/v1/worker/segments/{segment['id']}",
        headers=token_for(transcriber),
        json={"version": segment["version"], "verified": True},
    )
    assert r.status_code == 200, r.text
    post(client, transcriber, f"/worker/assignments/{tid}/submit", {"verification_declared": True, "gaps_confirmed": True})
    pt = post(
        client,
        admin,
        "/admin/tasks",
        {
            "order_id": str(oid),
            "role": "proofreader",
            "worker_id": str(reviewer.id),
            "due_at": due,
            "estimated_pay": "5.00",
        },
        status=201,
    )
    post(client, reviewer, f"/worker/assignments/{pt['id']}/accept")
    review_data = {
        "accuracy": 100,
        "formatting": 100,
        "verification": 100,
        "first_pass": 100,
        "approve": True,
        "gaps_confirmed": True,
    }
    post(client, reviewer, f"/worker/assignments/{pt['id']}/qa-review", review_data, status=201)
    working = db.get(TranscriptSegment, uuid.UUID(segment["id"]))
    approved_text = working.text
    working.text += " Changed after QA."
    db.commit()
    blocked = client.post(
        f"/api/v1/admin/tasks/{pt['id']}/finalize", headers=token_for(admin), json={"approve": True}
    )
    assert blocked.status_code == 409 and "changed after QA" in blocked.text
    working.text = approved_text
    db.commit()
    post(client, admin, f"/admin/tasks/{pt['id']}/finalize", {"approve": True})
    frozen = db.scalar(select(DeliveryVersion))
    assert frozen.pdf.startswith(b"%PDF") and frozen.docx.startswith(b"PK")
    assert db.get(Order, oid).status == OrderStatus.DELIVERED
    assert len(list(db.scalars(select(PayrollRecord)))) == 2
    assert float(db.scalar(select(QaReview.score))) == 100 and db.scalar(select(FormatReport.id))
    post(client, admin, f"/admin/orders/{oid}/push")
    url = f"/api/v1/client/orders/{oid}/deliveries/{frozen.id}/pdf"
    original = client.get(url, headers=token_for(customer)).content
    stranger = make_worker(db, role=UserRole.CLIENT)
    assert client.get(url, headers=token_for(stranger)).status_code == 404
    # Frozen delivery never re-renders from mutable working text.
    assert original.startswith(b"%PDF")
    db.get(TranscriptSegment, uuid.UUID(segment["id"])).text = "Later changed working copy"
    db.commit()
    assert client.get(url, headers=token_for(customer)).content == original
    rev = post(
        client,
        customer,
        f"/client/orders/{oid}/revisions",
        {"reason": "Please review the opening timestamp."},
        status=201,
    )
    assert all(p.status == PayrollStatus.DISPUTED for p in db.scalars(select(PayrollRecord)))
    post(
        client,
        admin,
        f"/admin/revisions/{rev['id']}/decide",
        {"approve": True, "notes": "Please check this timestamp."},
    )
    assert db.get(Order, oid).status == OrderStatus.REWORK_REQUIRED
    assert client.get(url, headers=token_for(customer)).content == original
    seg = db.get(TranscriptSegment, uuid.UUID(segment["id"]))
    r = client.patch(
        f"/api/v1/worker/segments/{seg.id}",
        headers=token_for(transcriber),
        json={"version": seg.version, "text": "The court is now on the record."},
    )
    assert r.status_code == 200, r.text
    r = client.patch(
        f"/api/v1/worker/segments/{seg.id}",
        headers=token_for(transcriber),
        json={"version": r.json()["version"], "verified": True},
    )
    assert r.status_code == 200, r.text
    post(client, transcriber, f"/worker/assignments/{tid}/submit", {"verification_declared": True, "gaps_confirmed": True})
    post(client, reviewer, f"/worker/assignments/{pt['id']}/qa-review", review_data, status=201)
    post(client, admin, f"/admin/tasks/{pt['id']}/finalize", {"approve": True})
    versions = list(db.scalars(select(DeliveryVersion).order_by(DeliveryVersion.version)))
    assert [v.version for v in versions] == [1, 2]
    assert versions[1].pdf != original
    assert client.get(url, headers=token_for(customer)).content == original
    assert db.get(RevisionRequest, uuid.UUID(rev["id"])).status == "completed"
    assert len(list(db.scalars(select(PayrollRecord)))) == 2


def test_cross_client_order_and_payment_evidence_rejected(client, db):
    _customer, _admin, oid = setup_order(client, db)
    stranger = make_worker(db, role=UserRole.CLIENT)
    assert client.get(f"/api/v1/client/orders/{oid}", headers=token_for(stranger)).status_code == 404
    q = db.scalar(select(Quote))
    q.checkout_session_id = "cs_test"
    db.commit()
    with pytest.raises(Exception, match="amount or currency"):
        apply_paid_session(
            db,
            {
                "id": "bad",
                "type": "checkout.session.completed",
                "data": {
                    "object": {
                        "id": "cs_test",
                        "payment_status": "paid",
                        "amount_total": 1,
                        "currency": "usd",
                        "metadata": {"quote_id": str(q.id)},
                    }
                },
            },
        )
    assert q.payment_status == "unpaid"


def test_scanner_freezes_uploaded_key_and_never_trusts_client_scan_status(client, db, monkeypatch):
    from app.services import uploads

    customer, _admin, oid = setup_order(client, db)
    mock = SimpleNamespace(
        generate_presigned_url=lambda *a, **k: "https://upload.example/signed", copy_object=lambda **k: {}
    )
    monkeypatch.setattr(uploads, "r2_configured", lambda: True)
    monkeypatch.setattr(uploads, "_r2_client", lambda: mock)
    upload = post(
        client,
        customer,
        f"/client/orders/{oid}/uploads",
        {"filename": "audio.mp3", "mime_type": "audio/mpeg", "size_bytes": 1000},
        status=201,
    )
    m = db.get(MediaFile, uuid.UUID(upload["id"]))
    assert m.scan_status == ScanStatus.PENDING and "/quarantine/" in m.r2_key
    monkeypatch.setattr(uploads, "verify_object", lambda media: ("verified-hash", 600, True, "etag-verified"))
    post(client, customer, f"/client/orders/{oid}/uploads/{m.id}/complete")
    db.refresh(m)
    assert m.scan_status == ScanStatus.CLEAN and "/original/" in m.r2_key and m.checksum == "verified-hash"


def test_mandatory_intake_gates(client, db):
    customer = make_worker(db, role=UserRole.CLIENT)
    for changes in (
        {"confidentiality_accepted": False},
        {"verbatim_mode": "clean"},
        {"jurisdiction": "Florida"},
    ):
        data = body()
        data.update(changes)
        r = client.post("/api/v1/client/orders", json=data, headers=token_for(customer))
        assert r.status_code == 422, r.text


def test_character_masking_preserves_master_and_spacing():
    from app.documents.layout import display_text

    master = "Account {{SENS:FINANCIAL}}1234 5678{{/SENS}}."
    assert display_text(master, redacted=True) == "Account XXXX XXXX."
    assert display_text(master) == "Account 1234 5678."
    assert "{{SENS:FINANCIAL}}" in master


def test_expired_quote_cannot_be_accepted(client, db):
    customer, _admin, oid = setup_order(client, db, accept=False)
    q = db.scalar(select(Quote))
    q.expires_at = datetime.now(UTC) - timedelta(seconds=1)
    db.commit()
    r = client.post(f"/api/v1/client/orders/{oid}/accept-quotation", headers=token_for(customer), json={"quote_id": str(q.id)})
    assert r.status_code == 409 and r.json()["code"] == "QUOTE_EXPIRED"


def test_payment_webhook_requires_a_valid_signature(client, monkeypatch):
    from app.api.v1 import production

    monkeypatch.setattr(
        production, "get_settings", lambda: SimpleNamespace(stripe_webhook_secret="whsec_testing")
    )
    r = client.post(
        "/api/v1/payments/stripe/webhook",
        content=b'{"type":"checkout.session.completed"}',
        headers={"stripe-signature": "invalid"},
    )
    assert r.status_code == 400 and r.json()["code"] == "INVALID_SIGNATURE"


def test_retention_release_credits_only_remaining_amount(db):
    from app.models import Wallet, WalletTransaction
    from app.services.wallets import credit_payroll_record, release_retention
    from tests.conftest import make_order

    worker = make_worker(db)
    admin = make_worker(db, role=UserRole.SUPER_ADMIN)
    order = make_order(db, status=OrderStatus.DELIVERED)
    pay = PayrollRecord(
        order_id=order.id,
        worker_id=worker.id,
        role="transcriber",
        base_amount=100,
        surcharge_amount=0,
        share_pct=0,
        calculated_amount=100,
        retained_amount=5,
        retention_release_at=datetime.now(UTC) + timedelta(days=7),
        status=PayrollStatus.HELD,
        currency="USD",
    )
    db.add(pay)
    db.commit()
    credit_payroll_record(db, admin=admin, record_id=pay.id)
    assert db.scalar(select(Wallet)).balance == Decimal("95.00")
    assert release_retention(db, admin)["released"] == 0
    pay.retention_release_at = datetime.now(UTC) - timedelta(seconds=1)
    db.commit()
    assert release_retention(db, admin)["released"] == 1
    credit_payroll_record(db, admin=admin, record_id=pay.id)
    credit_payroll_record(db, admin=admin, record_id=pay.id)
    assert db.scalar(select(Wallet)).balance == Decimal("100.00")
    assert len(list(db.scalars(select(WalletTransaction)))) == 1


def test_multi_recording_ai_uses_every_source_and_offsets_timestamps(db, monkeypatch):
    from app.ai import pipeline
    from app.core.adapters.transcription import DraftResult, DraftSegment, DraftWord
    from app.models import TranscriptionJob
    from tests.conftest import make_order

    make_worker(db)
    order = make_order(db, ai_authorized=True, external_ai_authorized=True)
    second = MediaFile(
        order_id=order.id,
        r2_key=f"orders/{order.id}/second.mp3",
        kind=MediaKind.ORIGINAL,
        mime_type="audio/mpeg",
        size_bytes=1000,
        duration_seconds=60,
        checksum="two",
        scan_status=ScanStatus.CLEAN,
        version=2,
    )
    db.add(second)
    db.flush()
    job = TranscriptionJob(order_id=order.id, media_file_id=second.id, model_used="assemblyai-universal")
    db.add(job)
    db.commit()
    calls = []

    def transcribe(source):
        calls.append(source)
        return DraftResult(
            model="test",
            segments=[DraftSegment(0, 1000, "A", "Hello", 0.9)],
            words=[DraftWord(0, 1000, "A", "Hello", 0.9)],
        )

    monkeypatch.setattr(
        pipeline.transcription, "adapter_for", lambda *args: SimpleNamespace(transcribe=transcribe)
    )
    monkeypatch.setattr(pipeline, "media_source", lambda m: m.r2_key)
    pipeline.run_job(db, job.id)
    assert len(calls) == 2
    segments = list(db.scalars(select(TranscriptSegment).order_by(TranscriptSegment.start_ms)))
    assert [s.start_ms for s in segments] == [0, 600000]
    assert len(job.source_result["recordings"]) == 2


def test_client_pays_half_before_and_half_after(client, db, monkeypatch):
    from app.payments import checkout as payments

    customer, admin, oid = setup_order(client, db)
    scanned(db, oid)
    order, q = db.get(Order, oid), db.scalar(select(Quote).where(Quote.order_id == oid))
    q.amount = Decimal("100.01")
    db.commit()
    created = []

    def create(params, options):
        created.append(params)
        return SimpleNamespace(id=f"cs_{len(created)}", url="https://checkout.example")

    sessions = SimpleNamespace(create=create, retrieve=lambda _: SimpleNamespace(status="complete"))
    mock = SimpleNamespace(v1=SimpleNamespace(checkout=SimpleNamespace(sessions=sessions)))
    monkeypatch.setattr(payments, "stripe_client", lambda: mock)
    real = payments.get_settings()
    monkeypatch.setattr(payments, "get_settings", lambda: real.model_copy(update={"stripe_secret_key": "sk_test_x"}))
    url = f"/client/orders/{oid}/checkout"
    seen = lambda: client.get(f"/api/v1/client/orders/{oid}", headers=token_for(customer)).json()

    def confirm(event_id, status="paid"):
        sent = created[-1]
        payments.apply_paid_session(db, {
            "id": event_id, "type": "checkout.session.completed",
            "data": {"object": {
                "id": f"cs_{len(created)}", "currency": "usd", "payment_status": status, "metadata": sent["metadata"],
                "amount_total": sent["line_items"][0]["price_data"]["unit_amount"], "payment_intent": event_id,
            }},
        })  # fmt: skip

    assert seen()["quote"]["next_payment"] == {"stage": "deposit", "amount": "50.01", "later": "50.00", "payable": True}
    post(client, customer, url)
    confirm("evt_0", "unpaid")
    assert q.payment_status == "unpaid"
    confirm("evt_1")
    confirm("evt_1")
    assert q.payment_status == "deposit_paid"
    # Half is enough to start, and the rest cannot be charged until the work is finished.
    assert seen()["quote"]["next_payment"] == {"stage": "balance", "amount": "50.00", "later": None, "payable": False}
    early = client.post("/api/v1" + url, headers=token_for(customer))
    assert early.status_code == 409 and early.json()["code"] == "BALANCE_NOT_DUE"
    post(client, admin, f"/admin/orders/{oid}/approve-intake")

    order.status = OrderStatus.DELIVERED
    version = DeliveryVersion(order_id=oid, version=1, source_hash="x", snapshot={"transcript": []}, artifacts={},
                              pdf=b"%PDF", docx=b"x", approved_by=admin.id)  # fmt: skip
    db.add(version)
    db.commit()
    post(client, admin, f"/admin/orders/{oid}/push")
    file = f"/api/v1/client/orders/{oid}/deliveries/{version.id}/pdf"
    assert seen()["stage"] == "awaiting_payment" and seen()["quote"]["next_payment"]["payable"]
    assert client.get(file, headers=token_for(customer)).status_code == 409
    # Asking for a revision must not open an unpaid transcript.
    asked = client.post(f"/api/v1/client/orders/{oid}/revisions", headers=token_for(customer),
                        json={"reason": "Please correct page two."})  # fmt: skip
    assert asked.status_code == 409 and client.get(file, headers=token_for(customer)).status_code == 409

    post(client, customer, url)
    assert set(created[-1]["payment_intent_data"]) == {"metadata"}  # charged at once, never held on the card
    confirm("evt_2")
    assert q.payment_status == "paid" and seen()["stage"] == "finalised" and seen()["quote"]["next_payment"] is None
    assert client.get(file, headers=token_for(customer)).status_code == 200
    revenue = client.get("/api/v1/admin/overview", headers=token_for(admin)).json()["timeline"]
    assert revenue[-1]["received"] == "100.01"


def test_older_held_balance_is_still_collected(db, monkeypatch):
    from app.payments import checkout as payments
    from app.services.intake import require_payment
    from tests.conftest import make_order

    make_worker(db, role=UserRole.CLIENT)
    order = make_order(db, commercial_gate_required=True)
    q = Quote(order_id=order.id, amount=Decimal("100.01"), breakdown={}, payment_status="secured",
              expires_at=datetime.now(UTC), balance_payment_intent_id="pi_balance")  # fmt: skip
    db.add(q)
    db.flush()
    order.accepted_quote_id = q.id
    db.commit()
    captured = []
    intent = SimpleNamespace(status="requires_capture", amount_capturable=5000, currency="usd", amount_received=0)

    def capture(*args, **kwargs):
        captured.append(args)
        return SimpleNamespace(status="succeeded", amount_received=5000, currency="usd")

    intents = SimpleNamespace(retrieve=lambda _: intent, capture=capture)
    monkeypatch.setattr(payments, "stripe_client", lambda: SimpleNamespace(v1=SimpleNamespace(payment_intents=intents)))
    require_payment(db, order)
    payments.capture_balance(db, q)
    payments.capture_balance(db, q)
    assert q.payment_status == "paid" and len(captured) == 1


def test_redacted_copies_are_refused(client, db):
    customer = make_worker(db, role=UserRole.CLIENT)
    r = client.post("/api/v1/client/orders", json=body(redacted_copy_required=True), headers=token_for(customer))
    assert r.status_code == 422


def test_standalone_proofreading_imports_client_source_and_releases(client, db, monkeypatch):
    from io import BytesIO

    from docx import Document

    from app.services import scoping

    _customer, admin, oid = setup_order(client, db, service="proofreading")
    post(
        client,
        admin,
        f"/admin/orders/{oid}/quote",
        {"amount": "25", "reason": "Agreed review price"},
        status=200,
    )
    paid(db, oid)
    scanned(db, oid)
    source = MediaFile(
        order_id=oid,
        r2_key=f"orders/{oid}/original/source.docx",
        kind=MediaKind.SOURCE_TRANSCRIPT,
        mime_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        size_bytes=1000,
        checksum="client-source",
        scan_status=ScanStatus.CLEAN,
    )
    db.add(source)
    db.commit()
    document = Document()
    document.add_paragraph("The court is on the record.")
    buf = BytesIO()
    document.save(buf)
    monkeypatch.setattr(
        scoping,
        "_r2_client",
        lambda: SimpleNamespace(get_object=lambda **kwargs: {"Body": BytesIO(buf.getvalue())}),
    )
    post(client, admin, f"/admin/orders/{oid}/approve-intake")
    reviewer = make_worker(db, role=UserRole.PROOFREADER)
    due = (datetime.now(UTC) + timedelta(days=2)).isoformat()
    task = post(
        client,
        admin,
        "/admin/tasks",
        {
            "order_id": str(oid),
            "role": "proofreader",
            "worker_id": str(reviewer.id),
            "due_at": due,
            "estimated_pay": "10",
        },
        status=201,
    )
    post(client, reviewer, f"/worker/assignments/{task['id']}/accept")
    seg = db.scalar(select(TranscriptSegment).where(TranscriptSegment.order_id == oid))
    assert seg.source == "client" and seg.timing_estimated
    r = client.patch(
        f"/api/v1/worker/segments/{seg.id}",
        headers=token_for(reviewer),
        json={
            "version": seg.version,
            "start_ms": 0,
            "end_ms": 5000,
            "flagged": False,
            "flag_note": None,
            "verified": True,
        },
    )
    assert r.status_code == 200, r.text
    post(
        client,
        reviewer,
        f"/worker/assignments/{task['id']}/qa-review",
        {"approve": True, "gaps_confirmed": True, "accuracy": 100, "formatting": 100, "verification": 100, "first_pass": 100},
        status=201,
    )
    post(client, admin, f"/admin/tasks/{task['id']}/finalize", {"approve": True})
    assert db.scalar(select(DeliveryVersion).where(DeliveryVersion.order_id == oid)).pdf.startswith(b"%PDF")
