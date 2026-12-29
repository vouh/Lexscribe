"""Transcript workspace: segments, speakers, autosave with correction history, and media access."""

import uuid

from sqlalchemy import select
from sqlalchemy.orm import Session

from app import audit
from app.core.config import get_settings
from app.core.errors import Conflict, DomainError, EligibilityError, NotFound
from app.models import Assignment, SegmentCorrection, Speaker, TranscriptSegment, User
from app.models.enums import EDITABLE_ASSIGNMENT_STATUSES, ScanStatus, SegmentReviewStatus
from app.redaction import invalid_tag_codes
from app.repositories import assignments as assignments_repo
from app.repositories import orders as orders_repo
from app.repositories import transcripts as transcripts_repo
from app.schemas.worker import (
    GlossaryTermOut,
    MediaOut,
    SegmentCreate,
    SegmentCreated,
    SegmentOut,
    SegmentPatch,
    SegmentSplit,
    SpeakerIn,
    SpeakerOut,
    WorkspaceOut,
)
from app.security.signing import presign_download
from app.services import assignments, eligibility


def workspace(db: Session, worker: User, assignment_id: uuid.UUID) -> WorkspaceOut:
    from app.rules import format_profile

    a = assignments.get_scoped(db, worker, assignment_id)
    assignments.require_content_access(a)
    # Opening unfinished work waits for compulsory assessments. Saving does not, so an open editor never loses text.
    if a.worker_id == worker.id and a.status in EDITABLE_ASSIGNMENT_STATUSES and (reasons := eligibility.compulsory_blockers(db, worker)):
        raise EligibilityError(reasons)
    speakers = transcripts_repo.speakers_for_order(db, a.order_id)
    segments = transcripts_repo.segments_for_order(db, a.order_id)
    audit.record(db, actor_id=worker.id, action="transcript.opened", entity_type="assignment", entity_id=a.id)
    db.commit()
    order = a.order
    profile = format_profile(
        order.transcript_type,
        verbatim_mode=str(getattr(order.verbatim_mode, "value", order.verbatim_mode)),
    )
    from app.rules.templates import resolve_template
    profile["template"] = resolve_template(order)
    return WorkspaceOut(
        assignment=assignments.to_out(db, [a])[0],
        editable=a.status in EDITABLE_ASSIGNMENT_STATUSES and a.role.value != "certifier",
        confidence_threshold=get_settings().ai_confidence_threshold,
        speakers=[SpeakerOut.model_validate(s) for s in speakers],
        segments=[SegmentOut.model_validate(s) for s in segments],
        media=media_for(db, a),
        format_profile=profile,
        ai_runs_used=int(getattr(order, "ai_runs_used", 0) or 0),
        max_ai_runs=int(getattr(order, "max_ai_runs", 3) or 3),
        glossary=[GlossaryTermOut.model_validate(g).model_dump(mode="json") for g in transcripts_repo.glossary_for_order(db, order.id)],
    )


def format_lint(db: Session, worker: User, assignment_id: uuid.UUID) -> dict:
    from app.validation import lint_segments

    a = assignments.get_scoped(db, worker, assignment_id)
    assignments.require_content_access(a)
    segments = transcripts_repo.segments_for_order(db, a.order_id)
    speakers = {s.id: (s.display_name or f"Speaker {s.label}") for s in transcripts_repo.speakers_for_order(db, a.order_id)}
    result = lint_segments(
        transcript_type=str(getattr(a.order.transcript_type, "value", a.order.transcript_type)),
        verbatim_mode=str(getattr(a.order.verbatim_mode, "value", a.order.verbatim_mode)),
        segments=segments,
        speaker_name=speakers,
        order=a.order,
        glossary=transcripts_repo.glossary_for_order(db, a.order_id),
    ).as_dict()
    from app.models.production import FormatReport
    from app.services.redaction_workflow import current_hash
    db.add(FormatReport(order_id=a.order_id, worker_id=worker.id, result=result, source_hash=current_hash(db, a.order)))
    db.commit()
    from app.validation.coverage import order_gaps

    return {**result, "gaps": order_gaps(db, a.order_id, segments)}


def preview(db: Session, worker: User, assignment_id: uuid.UUID, *, include_timestamps: bool = True) -> dict:
    from app.documents import build_preview

    a = assignments.get_scoped(db, worker, assignment_id)
    assignments.require_content_access(a)
    segments = transcripts_repo.segments_for_order(db, a.order_id)
    speakers = {s.id: (s.display_name or f"Speaker {s.label}") for s in transcripts_repo.speakers_for_order(db, a.order_id)}
    return build_preview(
        transcript_type=str(getattr(a.order.transcript_type, "value", a.order.transcript_type)),
        verbatim_mode=str(getattr(a.order.verbatim_mode, "value", a.order.verbatim_mode)),
        matter_name=a.order.matter_name,
        reference=a.order.reference,
        segments=segments,
        speaker_name=speakers,
        include_timestamps=include_timestamps,
        order=a.order,
        glossary=transcripts_repo.glossary_for_order(db, a.order_id),
    )


def export_document(db, worker, assignment_id, *, format, redacted=False):
    from app.documents.export import export_docx, export_pdf
    from app.documents.layout import paginate
    from app.models.enums import RedactionStatus
    from app.services.redaction_workflow import _latest, current_hash

    a = assignments.get_scoped(db, worker, assignment_id)
    assignments.require_content_access(a)
    if format not in {"docx", "pdf"}:
        raise DomainError("Choose DOCX or PDF", code="INVALID_FORMAT")
    from app.rules.templates import resolve_template
    template = resolve_template(a.order, strict=True)
    if template["initials_required"] and a.order.protected_identities is None:
        raise DomainError("An admin must confirm protected identities first", code="IDENTITY_REVIEW_REQUIRED")
    if redacted:
        req = _latest(db, a.order_id)
        if not a.order.redacted_copy_required or not req or req.status != RedactionStatus.GENERATED or req.source_hash != current_hash(db, a.order):
            raise Conflict("A current approved redacted copy is required", code="REDACTION_REVIEW_REQUIRED")
    segments = transcripts_repo.segments_for_order(db, a.order_id)
    speakers = {s.id: s.display_name or f"Speaker {s.label}" for s in transcripts_repo.speakers_for_order(db, a.order_id)}
    layout = paginate(a.order, segments, speakers, transcripts_repo.glossary_for_order(db, a.order_id), redacted=redacted)
    data = (export_docx if format == "docx" else export_pdf)(layout, a.order.reference)
    audit.record(db, actor_id=worker.id, action="transcript.exported", entity_type="order", entity_id=a.order_id,
                 meta={"format": format, "redacted": redacted, "template": template["base"], "version": template["version"]})
    db.commit()
    return data


def media_for(db: Session, a: Assignment) -> MediaOut:
    from app.schemas.worker import MediaSourceOut
    recordings = orders_repo.original_recordings(db, a.order_id)
    media = recordings[0] if recordings else None
    if media is None:
        return MediaOut(url=None, mime_type=None, duration_seconds=None, available=False, reason="No recording uploaded")
    if media.scan_status != ScanStatus.CLEAN:
        return MediaOut(
            url=None,
            mime_type=media.mime_type,
            duration_seconds=media.duration_seconds,
            available=False,
            reason="Recording is waiting for the virus scan" if media.scan_status == ScanStatus.PENDING else "Recording failed the virus scan",
        )
    sources = []
    offset = 0
    for item in recordings:
        link = presign_download(item.r2_key) if item.scan_status == ScanStatus.CLEAN else None
        sources.append(MediaSourceOut(id=item.id, url=link, mime_type=item.mime_type, duration_seconds=item.duration_seconds,
            available=link is not None, offset_ms=offset))
        offset += (item.duration_seconds or 0) * 1000
    url = sources[0].url
    return MediaOut(
        url=url,
        mime_type=media.mime_type,
        duration_seconds=offset // 1000,
        available=url is not None,
        reason=None if url else "File storage is not configured",
        recordings=sources,
    )


def _editable_assignment_for_order(db: Session, worker: User, order_id: uuid.UUID) -> Assignment:
    a = assignments_repo.editable_for_order(db, worker.id, order_id)
    if a is None:
        # Not theirs, or no longer editable: either way the segment is out of scope.
        raise NotFound("Segment not found")
    return a


def _check_tags(text: str) -> None:
    bad = invalid_tag_codes(text)
    if bad:
        raise DomainError(f"Unknown sensitive tag type(s): {', '.join(sorted(set(bad)))}", code="INVALID_TAG")


def autosave(db: Session, worker: User, segment_id: uuid.UUID, patch: SegmentPatch) -> SegmentOut:
    seg = db.get(TranscriptSegment, segment_id)
    if seg is None:
        raise NotFound("Segment not found")
    _editable_assignment_for_order(db, worker, seg.order_id)
    if patch.version != seg.version:
        raise Conflict("This segment changed since you loaded it. Reload to see the latest text.", code="STALE")

    def structure():
        return {"start_ms": seg.start_ms, "end_ms": seg.end_ms, "speaker_id": str(seg.speaker_id) if seg.speaker_id else None,
                "type": seg.segment_type, "role": seg.dialogue_role, "category": seg.action_category,
                "flagged": seg.flagged, "critical": seg.critical, "status": seg.review_status.value}

    previous_structure = structure()
    changed = False
    from app.documents.actions import ACTION_PHRASES, action_text

    new_type = patch.segment_type or seg.segment_type
    if patch.action_category is not None and patch.action_category not in ACTION_PHRASES:
        raise DomainError("Unknown action category", code="INVALID_ACTION")
    if new_type != seg.segment_type:
        seg.segment_type = new_type
        seg.review_status = SegmentReviewStatus.PENDING
        changed = True
    if "action_category" in patch.model_fields_set and patch.action_category != seg.action_category:
        seg.action_category = patch.action_category if new_type == "action" else None
        changed = True
    if new_type == "dialogue" and seg.action_category is not None:
        seg.action_category = None
        changed = True
    if "dialogue_role" in patch.model_fields_set and patch.dialogue_role != seg.dialogue_role:
        seg.dialogue_role = patch.dialogue_role
        seg.review_status = SegmentReviewStatus.PENDING
        changed = True
    if new_type == "action":
        seg.dialogue_role = None
    if new_type == "action" and (patch.text is not None or patch.segment_type is not None):
        patch.text = action_text(patch.text if patch.text is not None else seg.text)
    if patch.text is not None and patch.text != seg.text:
        _check_tags(patch.text)
        # Correction history: every text change keeps the before/after and who made it.
        db.add(
            SegmentCorrection(
                segment_id=seg.id, previous_text=seg.text, new_text=patch.text, corrected_by=worker.id
            )
        )
        seg.text = patch.text
        seg.review_status = SegmentReviewStatus.PENDING
        changed = True

    if "speaker_id" in patch.model_fields_set and patch.speaker_id != seg.speaker_id:
        if patch.speaker_id is not None:
            sp = db.get(Speaker, patch.speaker_id)
            if sp is None or sp.order_id != seg.order_id:
                raise DomainError("Speaker does not belong to this order", code="INVALID_SPEAKER")
        seg.speaker_id = patch.speaker_id
        changed = True

    new_start = patch.start_ms if patch.start_ms is not None else seg.start_ms
    new_end = patch.end_ms if patch.end_ms is not None else seg.end_ms
    if new_end < new_start:
        raise DomainError("end_ms must be after start_ms", code="INVALID_RANGE")
    if patch.start_ms is not None and patch.start_ms != seg.start_ms:
        seg.start_ms = patch.start_ms
        changed = True
    if patch.end_ms is not None and patch.end_ms != seg.end_ms:
        seg.end_ms = patch.end_ms
        changed = True
    if seg.timing_estimated and patch.start_ms is not None and patch.end_ms is not None and new_end > new_start:
        seg.timing_estimated = False
        changed = True
    if patch.verified and seg.timing_estimated:
        raise DomainError("Set the audio boundaries before verifying this segment", code="TIMING_REVIEW_REQUIRED")
    if changed and any(k in patch.model_fields_set for k in ("start_ms", "end_ms", "speaker_id", "segment_type")):
        seg.review_status = SegmentReviewStatus.PENDING

    if patch.verified is True and seg.review_status == SegmentReviewStatus.PENDING:
        seg.review_status = SegmentReviewStatus.VERIFIED
        changed = True
    elif patch.verified is False and seg.review_status == SegmentReviewStatus.VERIFIED:
        seg.review_status = SegmentReviewStatus.PENDING
        changed = True

    if patch.flagged is not None and patch.flagged != seg.flagged:
        seg.flagged = patch.flagged
        if not patch.flagged:
            seg.critical = False
        changed = True
    if patch.critical is not None and patch.critical != seg.critical:
        if patch.critical and not seg.flagged:
            raise DomainError("Flag the segment before marking it critical", code="INVALID_FLAG")
        seg.critical = patch.critical
        changed = True
    if "flag_note" in patch.model_fields_set and patch.flag_note != seg.flag_note:
        seg.flag_note = patch.flag_note
        changed = True

    if changed:
        seg.version += 1
        if previous_structure != structure():
            audit.record(db, actor_id=worker.id, action="transcript.segment_updated", entity_type="transcript_segment",
                         entity_id=seg.id, meta={"before": previous_structure, "after": structure()})
        db.commit()
    return SegmentOut.model_validate(seg)


def delete_segment(db: Session, worker: User, segment_id: uuid.UUID) -> None:
    seg = db.get(TranscriptSegment, segment_id)
    if seg is None:
        raise NotFound("Segment not found")
    _editable_assignment_for_order(db, worker, seg.order_id)
    history = list(
        db.scalars(
            select(SegmentCorrection)
            .where(SegmentCorrection.segment_id == seg.id)
            .order_by(SegmentCorrection.created_at)
        )
    )
    audit.record(
        db,
        actor_id=worker.id,
        action="transcript.segment_deleted",
        entity_type="transcript_segment",
        entity_id=seg.id,
        meta={
            "order_id": str(seg.order_id),
            "segment_index": seg.segment_index,
            "start_ms": seg.start_ms,
            "end_ms": seg.end_ms,
            "speaker_id": str(seg.speaker_id) if seg.speaker_id else None,
            "text": seg.text,
            "correction_history": [
                {
                    "previous_text": correction.previous_text,
                    "new_text": correction.new_text,
                    "corrected_by": str(correction.corrected_by),
                    "created_at": correction.created_at.isoformat() if correction.created_at else None,
                }
                for correction in history
            ],
        },
    )
    for correction in history:
        db.delete(correction)
    db.delete(seg)
    db.commit()


def split_segment(db: Session, worker: User, segment_id: uuid.UUID, body: SegmentSplit) -> SegmentCreated:
    seg = db.scalar(select(TranscriptSegment).where(TranscriptSegment.id == segment_id).with_for_update())
    if seg is None:
        raise NotFound("Segment not found")
    _editable_assignment_for_order(db, worker, seg.order_id)
    if seg.version != body.version:
        raise Conflict("This segment changed. Reload before splitting.", code="STALE")
    if seg.segment_type != "dialogue" or not seg.start_ms < body.at_ms < seg.end_ms:
        raise DomainError("Choose a time inside a dialogue segment", code="INVALID_RANGE")
    if not 0 <= body.text_offset <= len(seg.text):
        raise DomainError("Choose a text boundary inside the segment", code="INVALID_OFFSET")
    if "{{SENS:" in seg.text or "{{/SENS}}" in seg.text:
        raise DomainError("Remove sensitive markers before splitting, then retag both parts", code="TAGGED_SPLIT")
    original_text = seg.text
    new = TranscriptSegment(order_id=seg.order_id, segment_index=transcripts_repo.next_segment_index(db, seg.order_id),
        start_ms=body.at_ms, end_ms=seg.end_ms, speaker_id=seg.speaker_id, text=seg.text[body.text_offset:].strip(),
        segment_type="dialogue", dialogue_role=seg.dialogue_role, source="manual", review_status=SegmentReviewStatus.PENDING)
    seg.text = seg.text[:body.text_offset].strip()
    seg.end_ms = body.at_ms
    seg.review_status = SegmentReviewStatus.PENDING
    seg.version += 1
    db.add(new)
    db.flush()
    audit.record(db, actor_id=worker.id, action="transcript.segment_split", entity_type="transcript_segment",
        entity_id=seg.id, meta={"new_segment_id": str(new.id), "previous_text": original_text, "at_ms": body.at_ms})
    db.commit()
    return SegmentCreated(segment=SegmentOut.model_validate(new), updated=[SegmentOut.model_validate(seg)])


def create_segment(db: Session, worker: User, assignment_id: uuid.UUID, body: SegmentCreate) -> SegmentCreated:
    """Insert at the captured audio time and close the preceding manual window."""
    from app.documents.actions import ACTION_PHRASES, action_text
    a = assignments.get_scoped(db, worker, assignment_id, change=True)
    assignments.require_editable(a)
    if body.end_ms < body.start_ms:
        raise DomainError("end_ms must be after start_ms", code="INVALID_RANGE")
    _check_tags(body.text)
    if body.action_category is not None and body.action_category not in ACTION_PHRASES:
        raise DomainError("Unknown action category", code="INVALID_ACTION")
    if body.speaker_id is not None:
        sp = db.get(Speaker, body.speaker_id)
        if sp is None or sp.order_id != a.order_id:
            raise DomainError("Speaker does not belong to this order", code="INVALID_SPEAKER")

    next_index = transcripts_repo.next_segment_index(db, a.order_id)
    updated = []
    end = body.end_ms
    if body.capture_boundary:
        existing = transcripts_repo.segments_for_order(db, a.order_id)
        before = [s for s in existing if s.start_ms <= body.start_ms]
        after = [s.start_ms for s in existing if s.start_ms > body.start_ms]
        if after:
            end = min(after)
        elif end < body.start_ms:
            end = body.start_ms
        if before and before[-1].segment_type == "dialogue" and before[-1].source == "manual":
            previous = before[-1]
            if previous.end_ms != body.start_ms and (previous.end_ms > body.start_ms or not previous.text.strip()):
                old_end = previous.end_ms
                previous.end_ms = body.start_ms
                previous.version += 1
                previous.review_status = SegmentReviewStatus.PENDING
                updated.append(previous)
                audit.record(db, actor_id=worker.id, action="transcript.boundary_closed",
                    entity_type="transcript_segment", entity_id=previous.id,
                    meta={"previous_end_ms": old_end, "end_ms": body.start_ms})
    seg = TranscriptSegment(
        order_id=a.order_id,
        segment_index=next_index,
        start_ms=body.start_ms,
        end_ms=end,
        speaker_id=body.speaker_id if body.segment_type == "dialogue" else None,
        text=action_text(body.text) if body.segment_type == "action" else body.text,
        segment_type=body.segment_type,
        action_category=body.action_category if body.segment_type == "action" else None,
        dialogue_role=body.dialogue_role if body.segment_type == "dialogue" else None,
        source="manual",
        confidence=None,
        review_status=SegmentReviewStatus.PENDING,
        version=1,
    )
    db.add(seg)
    db.flush()
    audit.record(db, actor_id=worker.id, action="transcript.segment_created", entity_type="transcript_segment",
                 entity_id=seg.id, meta={"order_id": str(a.order_id), "start_ms": body.start_ms})
    db.commit()
    return SegmentCreated(segment=SegmentOut.model_validate(seg), updated=[SegmentOut.model_validate(s) for s in updated])


def add_speaker(db: Session, worker: User, assignment_id: uuid.UUID, body: SpeakerIn) -> SpeakerOut:
    a = assignments.get_scoped(db, worker, assignment_id, change=True)
    assignments.require_editable(a)
    if transcripts_repo.speaker_label_taken(db, a.order_id, body.label):
        raise Conflict(f"Speaker {body.label} already exists")
    sp = Speaker(order_id=a.order_id, label=body.label, display_name=body.display_name)
    db.add(sp)
    db.commit()
    return SpeakerOut.model_validate(sp)


def rename_speaker(db: Session, worker: User, speaker_id: uuid.UUID, display_name: str) -> SpeakerOut:
    sp = db.get(Speaker, speaker_id)
    if sp is None:
        raise NotFound("Speaker not found")
    _editable_assignment_for_order(db, worker, sp.order_id)
    previous = sp.display_name
    sp.display_name = display_name
    audit.record(
        db,
        actor_id=worker.id,
        action="speaker.renamed",
        entity_type="speaker",
        entity_id=sp.id,
        meta={"from": previous, "to": display_name},
    )
    db.commit()
    return SpeakerOut.model_validate(sp)


def delete_speaker(db: Session, worker: User, speaker_id: uuid.UUID) -> None:
    from sqlalchemy import update

    sp = db.get(Speaker, speaker_id)
    if sp is None:
        raise NotFound("Speaker not found")
    _editable_assignment_for_order(db, worker, sp.order_id)
    db.execute(
        update(TranscriptSegment)
        .where(TranscriptSegment.speaker_id == sp.id)
        .values(speaker_id=None)
    )
    audit.record(
        db,
        actor_id=worker.id,
        action="speaker.deleted",
        entity_type="speaker",
        entity_id=sp.id,
        meta={"label": sp.label, "display_name": sp.display_name},
    )
    db.delete(sp)
    db.commit()
