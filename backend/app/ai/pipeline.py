"""AI draft ingestion: run the permitted model on the order's recording and store structured segments.

The draft is a working aid only. Every segment starts as `pending` and a worker verifies it against the audio.
"""

import time
import uuid
from pathlib import Path

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app import audit
from app.core import events
from app.core.adapters import transcription
from app.core.adapters.transcription import DraftResult
from app.models import MediaFile, Order, SegmentCorrection, Speaker, TranscriptionJob, TranscriptSegment
from app.models.enums import JobStatus, ScanStatus, SegmentReviewStatus
from app.repositories import transcripts as transcripts_repo
from app.security.signing import local_media_filename, presign_download

_FIXTURES_AUDIO = Path(__file__).resolve().parents[2] / "fixtures" / "audio"


def media_source(media: MediaFile) -> str:
    """Public URL (R2) or absolute local path for seed demos (`local:` keys)."""
    local_name = local_media_filename(media.r2_key)
    if local_name:
        path = (_FIXTURES_AUDIO / local_name).resolve()
        if not path.is_file():
            raise RuntimeError(f"Local demo audio missing: {path}")
        return str(path)
    url = presign_download(media.r2_key)
    if url is None:
        raise RuntimeError("File storage is not configured")
    return url


def clear_untouched_draft(db: Session, order_id: uuid.UUID) -> None:
    """Remove stub/AI draft segments that a worker has never corrected (safe for re-run)."""
    segs = list(db.scalars(select(TranscriptSegment).where(TranscriptSegment.order_id == order_id)))
    if not segs:
        return
    seg_ids = [s.id for s in segs]
    if db.scalar(select(SegmentCorrection.id).where(SegmentCorrection.segment_id.in_(seg_ids)).limit(1)):
        raise RuntimeError("Order has worker corrections; refusing to overwrite transcript")
    if any(s.review_status != SegmentReviewStatus.PENDING for s in segs):
        raise RuntimeError("Order has reviewed segments; refusing to overwrite transcript")
    db.execute(delete(TranscriptSegment).where(TranscriptSegment.order_id == order_id))
    db.execute(delete(Speaker).where(Speaker.order_id == order_id))
    db.flush()


def store_draft(db: Session, order_id: uuid.UUID, result: DraftResult, *, replace_stub: bool = False) -> int:
    """Write the AI draft for the order. Returns the segment count."""
    if transcripts_repo.order_has_segments(db, order_id):
        if not replace_stub:
            raise RuntimeError("Order already has transcript segments; refusing to overwrite worker edits")
        clear_untouched_draft(db, order_id)

    speakers: dict[str, Speaker] = {}
    for i, seg in enumerate(result.segments):
        speaker = None
        if seg.speaker_label:
            speaker = speakers.get(seg.speaker_label)
            if speaker is None:
                speaker = Speaker(order_id=order_id, label=seg.speaker_label)
                db.add(speaker)
                db.flush()
                speakers[seg.speaker_label] = speaker
        db.add(
            TranscriptSegment(
                order_id=order_id,
                segment_index=i,
                start_ms=seg.start_ms,
                end_ms=seg.end_ms,
                speaker_id=speaker.id if speaker else None,
                text=seg.text,
                confidence=seg.confidence,
                review_status=SegmentReviewStatus.PENDING,
            )
        )
    return len(result.segments)


def run_job(db: Session, job_id: uuid.UUID, *, replace_stub: bool = False) -> None:
    job = db.get(TranscriptionJob, job_id)
    if job is None:
        raise ValueError(f"Transcription job {job_id} not found")
    order = db.get(Order, job.order_id)
    media = db.get(MediaFile, job.media_file_id)

    job.status = JobStatus.RUNNING
    db.commit()
    started = time.monotonic()
    try:
        if media is None or media.scan_status != ScanStatus.CLEAN:
            raise RuntimeError("Recording is missing or has not passed the virus scan")
        adapter = transcription.adapter_for(order, job.model_used)  # re-checks AI consent at run time
        source = media_source(media)
        result = adapter.transcribe(source)
        count = store_draft(db, order.id, result, replace_stub=replace_stub)
        job.status = JobStatus.DONE
    except Exception as exc:  # recorded on the job; Celery retry policy decides what happens next
        db.rollback()
        job = db.get(TranscriptionJob, job_id)
        job.status = JobStatus.FAILED
        job.error = str(exc)[:2000]
        job.processing_ms = int((time.monotonic() - started) * 1000)
        db.commit()
        raise

    job.processing_ms = int((time.monotonic() - started) * 1000)
    audit.record(
        db,
        actor_id=None,
        action="ai.draft_created",
        entity_type="transcription_job",
        entity_id=job.id,
        meta={"model": job.model_used, "segments": count, "order_id": str(order.id)},
    )
    db.commit()
    events.emit(events.DRAFT_READY, {"order_id": str(order.id), "job_id": str(job.id)})
