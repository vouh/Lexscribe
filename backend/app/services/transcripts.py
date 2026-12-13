"""Transcript workspace: segments, speakers, autosave with correction history, and media access."""

import uuid

from sqlalchemy.orm import Session

from app import audit
from app.core.config import get_settings
from app.core.errors import Conflict, DomainError, NotFound
from app.models import Assignment, SegmentCorrection, Speaker, TranscriptSegment, User
from app.models.enums import EDITABLE_ASSIGNMENT_STATUSES, ScanStatus, SegmentReviewStatus
from app.redaction import invalid_tag_codes
from app.repositories import assignments as assignments_repo
from app.repositories import orders as orders_repo
from app.repositories import transcripts as transcripts_repo
from app.schemas.worker import (
    MediaOut,
    SegmentCreate,
    SegmentOut,
    SegmentPatch,
    SpeakerIn,
    SpeakerOut,
    WorkspaceOut,
)
from app.security.signing import presign_download
from app.services import assignments


def workspace(db: Session, worker: User, assignment_id: uuid.UUID) -> WorkspaceOut:
    a = assignments.get_scoped(db, worker, assignment_id)
    assignments.require_content_access(a)
    speakers = transcripts_repo.speakers_for_order(db, a.order_id)
    segments = transcripts_repo.segments_for_order(db, a.order_id)
    audit.record(db, actor_id=worker.id, action="transcript.opened", entity_type="assignment", entity_id=a.id)
    db.commit()
    return WorkspaceOut(
        assignment=assignments.to_out(db, [a])[0],
        editable=a.status in EDITABLE_ASSIGNMENT_STATUSES,
        confidence_threshold=get_settings().ai_confidence_threshold,
        speakers=[SpeakerOut.model_validate(s) for s in speakers],
        segments=[SegmentOut.model_validate(s) for s in segments],
        media=media_for(db, a),
    )


def media_for(db: Session, a: Assignment) -> MediaOut:
    media = orders_repo.latest_original_media(db, a.order_id)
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
    url = presign_download(media.r2_key)
    return MediaOut(
        url=url,
        mime_type=media.mime_type,
        duration_seconds=media.duration_seconds,
        available=url is not None,
        reason=None if url else "File storage is not configured",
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

    changed = False
    if patch.text is not None and patch.text != seg.text:
        _check_tags(patch.text)
        # Correction history: every text change keeps the before/after and who made it.
        db.add(
            SegmentCorrection(
                segment_id=seg.id, previous_text=seg.text, new_text=patch.text, corrected_by=worker.id
            )
        )
        seg.text = patch.text
        seg.review_status = SegmentReviewStatus.CORRECTED
        changed = True

    if "speaker_id" in patch.model_fields_set and patch.speaker_id != seg.speaker_id:
        if patch.speaker_id is not None:
            sp = db.get(Speaker, patch.speaker_id)
            if sp is None or sp.order_id != seg.order_id:
                raise DomainError("Speaker does not belong to this order", code="INVALID_SPEAKER")
        seg.speaker_id = patch.speaker_id
        changed = True

    if patch.verified is True and seg.review_status == SegmentReviewStatus.PENDING:
        seg.review_status = SegmentReviewStatus.VERIFIED
        changed = True
    elif patch.verified is False and seg.review_status == SegmentReviewStatus.VERIFIED:
        seg.review_status = SegmentReviewStatus.PENDING
        changed = True

    if patch.flagged is not None and patch.flagged != seg.flagged:
        seg.flagged = patch.flagged
        changed = True
    if "flag_note" in patch.model_fields_set and patch.flag_note != seg.flag_note:
        seg.flag_note = patch.flag_note
        changed = True

    if changed:
        seg.version += 1
        db.commit()
    return SegmentOut.model_validate(seg)


def create_segment(db: Session, worker: User, assignment_id: uuid.UUID, body: SegmentCreate) -> SegmentOut:
    """Append a segment. Used for manual (AI OFF) transcription and for passages the draft missed."""
    a = assignments.get_scoped(db, worker, assignment_id)
    assignments.require_editable(a)
    if body.end_ms < body.start_ms:
        raise DomainError("end_ms must be after start_ms", code="INVALID_RANGE")
    _check_tags(body.text)
    if body.speaker_id is not None:
        sp = db.get(Speaker, body.speaker_id)
        if sp is None or sp.order_id != a.order_id:
            raise DomainError("Speaker does not belong to this order", code="INVALID_SPEAKER")

    next_index = transcripts_repo.next_segment_index(db, a.order_id)
    seg = TranscriptSegment(
        order_id=a.order_id,
        segment_index=next_index,
        start_ms=body.start_ms,
        end_ms=body.end_ms,
        speaker_id=body.speaker_id,
        text=body.text,
        confidence=None,
        review_status=SegmentReviewStatus.CORRECTED if body.text else SegmentReviewStatus.PENDING,
        version=1,
    )
    db.add(seg)
    db.commit()
    return SegmentOut.model_validate(seg)


def add_speaker(db: Session, worker: User, assignment_id: uuid.UUID, body: SpeakerIn) -> SpeakerOut:
    a = assignments.get_scoped(db, worker, assignment_id)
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
