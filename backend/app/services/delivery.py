"""Freeze approved deliverables and keep old versions available through revisions."""

import hashlib
from datetime import UTC, datetime, timedelta
from decimal import Decimal

from sqlalchemy import func, select

from app import audit
from app.core.errors import Conflict
from app.models import Assignment, Order, PayrollRecord, QaReview
from app.models.enums import (
    AssignmentRole,
    AssignmentStatus,
    OrderStatus,
    PayrollStatus,
    QaOutcome,
    SegmentReviewStatus,
)
from app.models.production import DeliveryVersion, FormatReport, RevisionRequest
from app.repositories import transcripts as repo
from app.repositories.orders import original_recordings
from app.services.redaction_workflow import current_hash


def latest(db, order_id):
    return db.scalar(
        select(DeliveryVersion)
        .where(DeliveryVersion.order_id == order_id)
        .order_by(DeliveryVersion.version.desc())
        .limit(1)
    )


def validate_for_release(db, order):
    from app.models.enums import RedactionStatus
    from app.services.intake import require_payment, require_recordings
    from app.services.redaction_workflow import _latest
    from app.validation import lint_segments

    require_payment(db, order)
    require_recordings(db, order)
    segments = repo.segments_for_order(db, order.id)
    if not segments or any(
        s.review_status == SegmentReviewStatus.PENDING or s.timing_estimated for s in segments
    ):
        raise Conflict("Every segment needs verified content and audio timing before release")
    if any(s.flagged for s in segments):
        raise Conflict("Resolve every uncertainty flag before final delivery")
    transcriber = db.scalar(
        select(Assignment).where(
            Assignment.order_id == order.id,
            Assignment.role == AssignmentRole.TRANSCRIBER,
            Assignment.status == AssignmentStatus.SUBMITTED_QA,
        )
    )
    from app.services.scoping import is_scoping

    scoping = is_scoping(db, order.id)
    if transcriber is None and scoping:
        transcriber = db.scalar(
            select(Assignment).where(
                Assignment.order_id == order.id,
                Assignment.role == AssignmentRole.PROOFREADER,
                Assignment.status == AssignmentStatus.SUBMITTED_QA,
            )
        )
    if not transcriber:
        raise Conflict("A submitted transcript is required")
    review = db.scalar(
        select(QaReview)
        .where(QaReview.assignment_id == transcriber.id)
        .order_by(QaReview.created_at.desc(), QaReview.id.desc())
        .limit(1)
    )
    if (
        not review
        or review.outcome != QaOutcome.PASS
        or (not scoping and review.reviewer_id == transcriber.worker_id)
    ):
        raise Conflict("An independent passing QA review is required")
    if review.source_hash != current_hash(db, order):
        raise Conflict("The transcript changed after QA. Obtain a fresh independent review.")
    speakers = {s.id: s.display_name or f"Speaker {s.label}" for s in repo.speakers_for_order(db, order.id)}
    lint = lint_segments(
        transcript_type=order.transcript_type.value,
        verbatim_mode=order.verbatim_mode.value,
        segments=segments,
        speaker_name=speakers,
        order=order,
        glossary=repo.glossary_for_order(db, order.id),
    )
    if not lint.ok:
        raise Conflict("The final transcript must pass formatting validation")
    if order.redacted_copy_required:
        request = _latest(db, order.id)
        if (
            not request
            or request.status != RedactionStatus.GENERATED
            or request.source_hash != current_hash(db, order)
        ):
            raise Conflict("A current approved redacted copy is required")
    return segments, speakers, lint


def freeze(db, admin, order):
    from app.documents.export import export_docx, export_pdf
    from app.documents.layout import display_text, paginate
    from app.redaction import harvest
    from app.rules.templates import resolve_template

    segments, speakers, lint = validate_for_release(db, order)
    template = resolve_template(order, strict=True)
    if template["initials_required"] and order.protected_identities is None:
        raise Conflict("Confirm the approved protected identities before delivery")
    glossary = repo.glossary_for_order(db, order.id)
    layout = paginate(order, segments, speakers, glossary)
    index = harvest(db, order_id=order.id, segments=segments, actor_id=admin.id)
    pdf, docx = export_pdf(layout, order.reference), export_docx(layout, order.reference)
    red_pdf = red_docx = None
    if order.redacted_copy_required:
        red_layout = paginate(order, segments, speakers, glossary, redacted=True)
        red_pdf, red_docx = export_pdf(red_layout, order.reference), export_docx(red_layout, order.reference)
    if order.accepted_quote_id:
        from app.models.production import Quote
        from app.payments.checkout import capture_balance

        quote = db.get(Quote, order.accepted_quote_id)
        if quote:
            capture_balance(db, quote)
    number = (
        db.scalar(select(func.max(DeliveryVersion.version)).where(DeliveryVersion.order_id == order.id)) or 0
    ) + 1
    identities = order.protected_identities if template["initials_required"] else {}
    snapshot = {
        "template": template,
        "sensitive_index": index.entries,
        "recordings": [
            {
                "id": str(m.id),
                "checksum": m.checksum,
                "storage_key": m.r2_key,
                "version": m.version,
                "duration_seconds": m.duration_seconds,
            }
            for m in original_recordings(db, order.id)
        ],
        "matter_name": display_text(order.matter_name or "", identities=identities),
        "transcript": [
            {
                "start_ms": s.start_ms,
                "speaker": display_text(speakers.get(s.speaker_id, ""), identities=identities)
                if s.segment_type == "dialogue"
                else None,
                "text": display_text(s.text, identities=identities),
            }
            for s in segments
        ],
    }
    hashes = {
        name: hashlib.sha256(data).hexdigest()
        for name, data in (
            ("pdf", pdf),
            ("docx", docx),
            ("redacted_pdf", red_pdf),
            ("redacted_docx", red_docx),
        )
        if data is not None
    }
    version = DeliveryVersion(
        order_id=order.id,
        version=number,
        source_hash=current_hash(db, order),
        snapshot=snapshot,
        artifacts=hashes,
        pdf=pdf,
        docx=docx,
        redacted_pdf=red_pdf,
        redacted_docx=red_docx,
        approved_by=admin.id,
    )
    db.add(version)
    db.add(
        FormatReport(
            order_id=order.id, worker_id=admin.id, result=lint.as_dict(), source_hash=current_hash(db, order)
        )
    )
    # Admin task amounts are the launch source of worker pay. No percentage allocation is inferred.
    allocations = list(
        db.scalars(
            select(Assignment).where(
                Assignment.order_id == order.id,
                Assignment.status.in_([AssignmentStatus.SUBMITTED_QA, AssignmentStatus.COMPLETED]),
            )
        )
    )
    for assignment in allocations:
        exists = db.scalar(
            select(PayrollRecord.id).where(
                PayrollRecord.order_id == order.id,
                PayrollRecord.worker_id == assignment.worker_id,
                PayrollRecord.role == assignment.role,
            )
        )
        if assignment.worker_id and not exists:
            amount = assignment.estimated_pay
            db.add(
                PayrollRecord(
                    order_id=order.id,
                    worker_id=assignment.worker_id,
                    role=assignment.role,
                    currency=assignment.pay_currency,
                    base_amount=amount,
                    surcharge_amount=0,
                    share_pct=0,
                    calculated_amount=amount,
                    retained_amount=Decimal(str(amount)) * Decimal(".05"),
                    retention_release_at=datetime.now(UTC) + timedelta(days=7),
                    status=PayrollStatus.HELD,
                )
            )
    for revision in db.scalars(
        select(RevisionRequest).where(
            RevisionRequest.order_id == order.id, RevisionRequest.status == "approved"
        )
    ):
        revision.status = "completed"
    for pay in db.scalars(
        select(PayrollRecord).where(
            PayrollRecord.order_id == order.id, PayrollRecord.status == PayrollStatus.DISPUTED
        )
    ):
        pay.status = PayrollStatus.HELD
        pay.retention_release_at = datetime.now(UTC) + timedelta(days=7)
    audit.record(
        db,
        actor_id=admin.id,
        action="delivery.frozen",
        entity_type="order",
        entity_id=order.id,
        meta={"version": number, "checksums": hashes},
    )
    db.flush()
    return version


def request_revision(db, user, order, reason):
    if order.status not in {OrderStatus.DELIVERED, OrderStatus.SETTLEMENT_ELIGIBLE}:
        raise Conflict("Only delivered work can be revised")
    if db.scalar(
        select(RevisionRequest.id).where(
            RevisionRequest.order_id == order.id, RevisionRequest.status.in_(["requested", "approved"])
        )
    ):
        raise Conflict("A revision is already open")
    delivered = latest(db, order.id)
    if delivered is None:
        raise Conflict("No frozen delivery exists")
    revision = RevisionRequest(
        order_id=order.id, delivery_id=delivered.id, requested_by=user.id, reason=reason
    )
    db.add(revision)
    for pay in db.scalars(
        select(PayrollRecord).where(
            PayrollRecord.order_id == order.id, PayrollRecord.status != PayrollStatus.PAID
        )
    ):
        pay.status = PayrollStatus.DISPUTED
    audit.record(db, actor_id=user.id, action="revision.requested", entity_type="order", entity_id=order.id)
    db.commit()
    return revision


def decide_revision(db, admin, revision_id, body):
    revision = db.scalar(select(RevisionRequest).where(RevisionRequest.id == revision_id).with_for_update())
    if not revision or revision.status != "requested":
        raise Conflict("No pending revision found")
    order = db.get(Order, revision.order_id)
    revision.decision_notes = body.notes
    revision.status = "approved" if body.approve else "rejected"
    if body.approve:
        from app.core.orchestration import transition

        transition(order, OrderStatus.REWORK_REQUIRED)
        for a in db.scalars(
            select(Assignment).where(
                Assignment.order_id == order.id, Assignment.status == AssignmentStatus.COMPLETED
            )
        ):
            a.status = (
                AssignmentStatus.RETURNED
                if a.role == AssignmentRole.TRANSCRIBER
                else AssignmentStatus.IN_PROGRESS
            )
            a.completed_at = None
    else:
        for pay in db.scalars(
            select(PayrollRecord).where(
                PayrollRecord.order_id == order.id, PayrollRecord.status == PayrollStatus.DISPUTED
            )
        ):
            pay.status = PayrollStatus.HELD
    audit.record(
        db,
        actor_id=admin.id,
        action="revision.decided",
        entity_type="revision_request",
        entity_id=revision.id,
        meta={"approved": body.approve, "notes": body.notes},
    )
    db.commit()
    return revision
