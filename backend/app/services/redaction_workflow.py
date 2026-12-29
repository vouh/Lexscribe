"""Approve-redaction workflow: review sensitive index → approve → generate derived copy."""

from __future__ import annotations

import hashlib
import json
import uuid
from datetime import UTC, datetime

from sqlalchemy import select
from sqlalchemy.orm import Session

from app import audit
from app.core.errors import Conflict, DomainError
from app.models import RedactionRequest, SensitiveIndex, User
from app.models.enums import AssignmentRole, AssignmentStatus, RedactionStatus
from app.repositories import transcripts as transcripts_repo
from app.services import access, assignments


def source_hash(order, segments, speakers, glossary=()):
    from app.documents.actions import ACTION_PHRASES
    from app.rules.loader import load_spec

    payload = {
        "format_rules": load_spec(order.transcript_type),
        "controlled_actions": ACTION_PHRASES,
        "segments": [(str(s.id), s.start_ms, s.end_ms, str(s.speaker_id), s.text, s.segment_type, s.dialogue_role) for s in segments],
        "speakers": sorted((str(s.id), s.label, s.display_name) for s in speakers),
        "glossary": sorted((g.term, g.expansion or "") for g in glossary),
        "template": [str(order.transcript_type), str(order.case_type), str(order.verbatim_mode),
                     order.proceeding_type, order.template_version, order.timestamp_mode,
                     order.timestamp_interval_seconds, order.protected_identities, order.matter_name,
                     order.protect_identities, order.template_options, order.redaction_categories, order.redaction_policy_approved],
    }
    return hashlib.sha256(json.dumps(payload, sort_keys=True, default=str).encode()).hexdigest()


def current_hash(db, order):
    value = source_hash(order, transcripts_repo.segments_for_order(db, order.id),
                       transcripts_repo.speakers_for_order(db, order.id),
                       transcripts_repo.glossary_for_order(db, order.id))
    from app.models import OrderControl, OrderIntake
    controls = db.get(OrderControl,order.id)
    if controls and controls.confirmed_at:
        record = db.scalar(select(OrderIntake).where(OrderIntake.order_id==order.id))
        reviewed = {key: (record.details or {}).get(key) for key in ("court","county","cause_number","speaker_names","language","exhibit_handling","multi_volume","filed_public")} if record else {}
        value = hashlib.sha256((value+json.dumps(reviewed,sort_keys=True,default=str)).encode()).hexdigest()
    return value


def _speaker_map(db: Session, order_id: uuid.UUID) -> dict:
    return {s.id: (s.display_name or f"Speaker {s.label}") for s in transcripts_repo.speakers_for_order(db, order_id)}


def _latest(db: Session, order_id: uuid.UUID) -> RedactionRequest | None:
    return db.scalar(
        select(RedactionRequest)
        .where(RedactionRequest.order_id == order_id)
        .order_by(RedactionRequest.created_at.desc(), RedactionRequest.id.desc())
        .limit(1)
    )


def get_status(db: Session, worker: User, assignment_id: uuid.UUID) -> dict:
    a = assignments.get_scoped(db, worker, assignment_id)
    assignments.require_content_access(a)
    index = db.get(SensitiveIndex, a.order_id)
    req = _latest(db, a.order_id)
    segments = {str(s.id): s for s in transcripts_repo.segments_for_order(db, a.order_id)}
    entries = []
    for entry in (index.entries or []) if index else []:
        seg = segments.get(entry["segment_id"])
        start, end = entry.get("span_start"), entry.get("span_end")
        entries.append({**entry, "value": seg.text[start:end] if seg and start is not None and end is not None else None})
    return {
        "order_id": str(a.order_id),
        "redacted_copy_required": bool(a.order.redacted_copy_required),
        "index_empty": True if index is None else bool(index.is_empty),
        "tag_count": 0 if index is None else len(index.entries or []),
        "entries": entries,
        "request": None
        if req is None
        else {
            "id": str(req.id),
            "status": req.status.value if hasattr(req.status, "value") else str(req.status),
            "review_notes": req.review_notes,
            "redacted_text": req.redacted_text,
            "reviewed_at": req.reviewed_at.isoformat() if req.reviewed_at else None,
        },
    }


def request_review(db: Session, worker: User, assignment_id: uuid.UUID) -> dict:
    a = assignments.get_scoped(db, worker, assignment_id, change=True)
    if not a.order.redacted_copy_required:
        raise Conflict("This order does not request a redacted copy")
    if a.role not in (AssignmentRole.PROOFREADER, AssignmentRole.TRANSCRIBER) and str(
        getattr(worker.role, "value", worker.role)
    ) not in {"admin", "super_admin"}:
        raise DomainError("Only production roles can request redaction review", code="FORBIDDEN")
    existing = _latest(db, a.order_id)
    if existing and existing.status in {
        RedactionStatus.PENDING_REVIEW,
        RedactionStatus.PENDING_APPROVAL,
        RedactionStatus.APPROVED,
        RedactionStatus.GENERATED,
    }:
        if existing.source_hash == current_hash(db, a.order):
            raise Conflict(f"Redaction already {existing.status}")
        if existing.status in {RedactionStatus.PENDING_REVIEW, RedactionStatus.PENDING_APPROVAL}:
            existing.status = RedactionStatus.REJECTED
            existing.review_notes = "Source changed; superseded by a new review."
    from app.redaction.policy import require_approved_spans
    require_approved_spans(a.order, transcripts_repo.segments_for_order(db, a.order_id))
    from app.redaction import harvest
    harvest(db, order_id=a.order_id, segments=transcripts_repo.segments_for_order(db, a.order_id), actor_id=worker.id)
    req = RedactionRequest(
        id=uuid.uuid4(),
        order_id=a.order_id,
        status=RedactionStatus.PENDING_APPROVAL,
        requested_by=worker.id,
        source_hash=current_hash(db, a.order),
    )
    db.add(req)
    audit.record(
        db,
        actor_id=worker.id,
        action="redaction.requested",
        entity_type="order",
        entity_id=a.order_id,
        meta={"request_id": str(req.id)},
    )
    db.commit()
    return get_status(db, worker, assignment_id)


def decide(
    db: Session,
    worker: User,
    assignment_id: uuid.UUID,
    *,
    approve: bool,
    notes: str | None,
    include_timestamps: bool = False,
) -> dict:
    a = assignments.get_scoped(db, worker, assignment_id, change=True)
    # Approvers: proofreader on this order, or admin roles.
    is_admin = access.can(db, worker, "qa.approve")
    is_proof = a.role == AssignmentRole.PROOFREADER and a.status in {
        AssignmentStatus.IN_PROGRESS,
        AssignmentStatus.RETURNED,
        AssignmentStatus.SUBMITTED_QA,
    }
    if not (is_admin or is_proof):
        raise DomainError("Only proofreader or admin can approve redaction", code="FORBIDDEN")

    req = _latest(db, a.order_id)
    if req is None or req.status not in {RedactionStatus.PENDING_APPROVAL, RedactionStatus.PENDING_REVIEW}:
        raise Conflict("No redaction request awaiting approval")
    if approve and req.source_hash != current_hash(db, a.order):
        raise Conflict("The source changed. Request a fresh redaction review.")

    req.reviewed_by = worker.id
    req.reviewed_at = datetime.now(UTC)
    req.review_notes = (notes or "").strip() or None
    if not approve:
        req.status = RedactionStatus.REJECTED
        audit.record(
            db,
            actor_id=worker.id,
            action="redaction.rejected",
            entity_type="order",
            entity_id=a.order_id,
            meta={"request_id": str(req.id)},
        )
        db.commit()
        return get_status(db, worker, assignment_id)

    segments = transcripts_repo.segments_for_order(db, a.order_id)
    from app.redaction.policy import require_approved_spans
    require_approved_spans(a.order, segments)
    from app.documents.layout import paginate
    layout = paginate(a.order, segments, _speaker_map(db, a.order_id),
                      transcripts_repo.glossary_for_order(db, a.order_id),
                      timestamps=include_timestamps or None, redacted=True)
    text = "\n\n".join("\n".join(page) for page in layout["pages"])
    req.redacted_text = text
    req.source_hash = current_hash(db, a.order)
    req.status = RedactionStatus.GENERATED
    audit.record(
        db,
        actor_id=worker.id,
        action="redaction.generated",
        entity_type="order",
        entity_id=a.order_id,
        meta={"request_id": str(req.id), "chars": len(text)},
    )
    db.commit()
    return get_status(db, worker, assignment_id)
