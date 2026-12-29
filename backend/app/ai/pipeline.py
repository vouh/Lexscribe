"""AI draft ingestion: run the permitted model on the order's recording and store structured segments.

The draft is a working aid only. Every segment starts as `pending` and a worker verifies it against the audio.
"""

import time
import uuid
from collections import Counter
from dataclasses import asdict, replace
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


def draft_has_worker_edits(db: Session, order_id: uuid.UUID) -> bool:
    """True when any segment was corrected or left pending-only verification/correction states."""
    segs = list(db.scalars(select(TranscriptSegment).where(TranscriptSegment.order_id == order_id)))
    if not segs:
        return False
    if any(s.source == "aligned" for s in segs) or (
        any(s.source == "manual" for s in segs) and any(s.source == "ai" for s in segs)
    ):
        return True
    if any(s.review_status != SegmentReviewStatus.PENDING for s in segs):
        return True
    seg_ids = [s.id for s in segs]
    return (
        db.scalar(select(SegmentCorrection.id).where(SegmentCorrection.segment_id.in_(seg_ids)).limit(1)) is not None
    )


def clear_untouched_draft(db: Session, order_id: uuid.UUID) -> None:
    """Remove stub/AI draft segments that a worker has never corrected (safe for re-run)."""
    segs = list(db.scalars(select(TranscriptSegment).where(TranscriptSegment.order_id == order_id)))
    if not segs:
        return
    if draft_has_worker_edits(db, order_id):
        raise RuntimeError("Order has expert corrections; refusing to overwrite transcript")
    db.execute(delete(TranscriptSegment).where(TranscriptSegment.order_id == order_id))
    db.execute(delete(Speaker).where(Speaker.order_id == order_id))
    db.flush()


def clear_draft_force(db: Session, order_id: uuid.UUID) -> None:
    """Delete all segments, corrections, and speakers so a confirmed AI re-run can replace the draft."""
    segs = list(db.scalars(select(TranscriptSegment).where(TranscriptSegment.order_id == order_id)))
    if segs:
        seg_ids = [s.id for s in segs]
        db.execute(delete(SegmentCorrection).where(SegmentCorrection.segment_id.in_(seg_ids)))
    db.execute(delete(TranscriptSegment).where(TranscriptSegment.order_id == order_id))
    db.execute(delete(Speaker).where(Speaker.order_id == order_id))
    db.flush()


def store_draft(
    db: Session, order_id: uuid.UUID, result: DraftResult, *, replace_stub: bool = False, force: bool = False
) -> int:
    """Write the AI draft for the order. Returns the segment count."""
    existing = transcripts_repo.segments_for_order(db, order_id)
    manual = [s for s in existing if s.source == "manual"]
    if force and existing and any(s.source in {"manual", "aligned"} for s in existing) and not any(
        s.source == "legacy" for s in existing
    ):
        # Keep the worker's boundaries and actions when replacing an aligned draft.
        for seg in existing:
            if seg.source == "aligned" and seg.segment_type == "dialogue":
                seg.text = ""
                seg.source = "manual"
                seg.review_status = SegmentReviewStatus.PENDING
                seg.flagged = seg.critical = False
                seg.flag_note = None
                seg.version += 1
            elif seg.source == "ai":
                db.execute(delete(SegmentCorrection).where(SegmentCorrection.segment_id == seg.id))
                db.delete(seg)
        db.flush()
        return fill_timeline(db, order_id, transcripts_repo.segments_for_order(db, order_id), result)
    if manual and not force and not any(s.source in {"ai", "aligned", "legacy"} for s in existing):
        return fill_timeline(db, order_id, existing, result)
    if transcripts_repo.order_has_segments(db, order_id):
        if not replace_stub and not force:
            raise RuntimeError("Order already has transcript segments; refusing to overwrite expert edits")
        if force:
            clear_draft_force(db, order_id)
        else:
            clear_untouched_draft(db, order_id)

    # Reuse speakers the worker already created (or left from a prior draft) —
    # (order_id, label) is unique and a blind INSERT fails with UniqueViolation.
    speakers: dict[str, Speaker] = {s.label: s for s in transcripts_repo.speakers_for_order(db, order_id)}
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
                source="ai",
                timing_estimated=result.timing_estimated,
                flagged=result.timing_estimated,
                flag_note="Timing estimated; align manually to the audio" if result.timing_estimated else None,
                review_status=SegmentReviewStatus.PENDING,
            )
        )
    return len(result.segments)


def _confidence(words) -> float | None:
    known = [w.confidence for w in words if w.confidence is not None]
    return round(sum(known) / len(known), 3) if known else None


def fill_timeline(db: Session, order_id: uuid.UUID, existing: list, result: DraftResult) -> int:
    from app.ai.alignment import align_words, group_unmatched, match_voices

    windows = [s for s in existing if s.segment_type == "dialogue"]
    speakers = {s.label: s for s in transcripts_repo.speakers_for_order(db, order_id)}

    voices: dict = {}

    def speaker_id(label):
        """The speaker for an AI voice. A voice's own letter means nothing about the worker's named speakers."""
        if not label:
            return None
        if label not in voices:
            sp = speakers.get(label)
            if sp is None or sp.display_name:
                name, n = label, 2
                while name in speakers:
                    name, n = f"{label}{n}", n + 1
                sp = Speaker(order_id=order_id, label=name)
                db.add(sp)
                db.flush()
                speakers[name] = sp
            voices[label] = sp.id
        return voices[label]

    next_index = transcripts_repo.next_segment_index(db, order_id)
    if result.words:
        assigned, notes, unmatched = align_words(windows, result.words)
        voices.update(match_voices(windows, assigned))
        for seg in windows:
            words = assigned.get(seg.id, [])
            if not words:
                continue
            heard = Counter(w.speaker_label for w in words if w.speaker_label)
            runs = []
            for word in words:
                # The worker's segment and speaker stand. Only a segment without a speaker is divided by voice.
                if not runs or (not seg.speaker_id and runs[-1][0] != word.speaker_label):
                    runs.append((word.speaker_label, []))
                runs[-1][1].append(word)
            if seg.speaker_id and heard:
                main, _ = heard.most_common(1)[0]
                if voices.get(main) != seg.speaker_id:
                    notes[seg.id].append("Check speaker attribution")
                if sum(heard.values()) - heard[main] >= 3:
                    notes[seg.id].append("More than one voice heard; check for a missed speaker change")
            original_end = seg.end_ms
            for i, (label, run) in enumerate(runs):
                start = seg.start_ms if i == 0 else max(seg.start_ms, run[0].start_ms)
                end = original_end if i == len(runs) - 1 else max(run[-1].end_ms, runs[i + 1][1][0].start_ms)
                text = " ".join(w.text for w in run)
                overlap = i + 1 < len(runs) and run[-1].end_ms > runs[i + 1][1][0].start_ms
                if i == 0:
                    seg.text = text
                    seg.source = "aligned"
                    seg.end_ms = end
                    seg.confidence = _confidence(run)
                    if not seg.speaker_id:
                        seg.speaker_id = speaker_id(label)
                    if overlap:
                        notes[seg.id].append("Overlapping speakers; review crosstalk")
                else:
                    crosstalk = overlap or run[0].start_ms < runs[i - 1][1][-1].end_ms
                    db.add(TranscriptSegment(order_id=order_id, segment_index=next_index,
                        start_ms=start, end_ms=end, speaker_id=speaker_id(label), text=text, source="aligned",
                        confidence=_confidence(run), flagged=crosstalk,
                        flag_note="Overlapping speakers; review crosstalk" if crosstalk else None,
                        review_status=SegmentReviewStatus.PENDING))
                    next_index += 1
            if notes.get(seg.id):
                seg.flagged = True
                seg.flag_note = "; ".join(dict.fromkeys(notes[seg.id]))
            seg.version += 1
            seg.review_status = SegmentReviewStatus.PENDING
        for words, reason in group_unmatched(unmatched, [s.start_ms for s in windows]):
            timed = words[0].start_ms is not None and words[-1].end_ms is not None
            start = words[0].start_ms or 0
            db.add(TranscriptSegment(order_id=order_id, segment_index=next_index,
                start_ms=start, end_ms=max(start, words[-1].end_ms or start), speaker_id=speaker_id(words[0].speaker_label),
                text=" ".join(w.text for w in words), source="ai", confidence=_confidence(words),
                flagged=True, flag_note=reason, timing_estimated=not timed,
                review_status=SegmentReviewStatus.PENDING))
            next_index += 1
    else:
        for seg in result.segments:
            db.add(TranscriptSegment(order_id=order_id, segment_index=next_index,
                start_ms=seg.start_ms, end_ms=seg.end_ms, speaker_id=speaker_id(seg.speaker_label),
                text=seg.text, confidence=seg.confidence, source="ai", flagged=True,
                timing_estimated=result.timing_estimated,
                flag_note="Word timestamps unavailable; align manually to the audio",
                review_status=SegmentReviewStatus.PENDING))
            next_index += 1
    db.flush()
    return len(transcripts_repo.segments_for_order(db, order_id))


def run_job(db: Session, job_id: uuid.UUID, *, replace_stub: bool = False, force: bool = False) -> None:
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
        from app.repositories.orders import original_recordings
        parts, words, snapshots = [], [], []
        offset, all_timed, estimated = 0, True, False
        recordings = original_recordings(db, order.id)
        for recording in recordings:
            if recording.scan_status != ScanStatus.CLEAN:
                raise RuntimeError("Every recording must pass scanning")
            draft = adapter.transcribe(media_source(recording))
            snapshots.append({"media_id": str(recording.id), "offset_ms": offset, "result": asdict(draft)})
            parts.extend(replace(s, start_ms=s.start_ms + offset, end_ms=s.end_ms + offset,
                                 speaker_label=f"{len(snapshots)}-{s.speaker_label}" if s.speaker_label and len(recordings) > 1 else s.speaker_label)
                         for s in draft.segments)
            if draft.words is None:
                all_timed = False
            else:
                words.extend(replace(w, start_ms=w.start_ms + offset if w.start_ms is not None else None,
                    end_ms=w.end_ms + offset if w.end_ms is not None else None,
                    speaker_label=f"{len(snapshots)}-{w.speaker_label}" if w.speaker_label and len(recordings) > 1 else w.speaker_label)
                    for w in draft.words)
            estimated = estimated or draft.timing_estimated
            offset += (recording.duration_seconds or 0) * 1000
        result = DraftResult(model=job.model_used, segments=parts, words=words if all_timed else None, timing_estimated=estimated)
        job.source_result = asdict(result)
        job.source_result["recordings"] = snapshots
        if force:
            old = transcripts_repo.segments_for_order(db, order.id)
            corrections = list(db.scalars(select(SegmentCorrection).where(
                SegmentCorrection.segment_id.in_([s.id for s in old]))))
            job.replaced_snapshot = {
                "segments": [{"id": str(s.id), "index": s.segment_index, "start_ms": s.start_ms,
                    "end_ms": s.end_ms, "speaker_id": str(s.speaker_id) if s.speaker_id else None,
                    "text": s.text, "type": s.segment_type, "role": s.dialogue_role,
                    "category": s.action_category, "status": s.review_status.value,
                    "flagged": s.flagged, "critical": s.critical, "version": s.version} for s in old],
                "corrections": [{"segment_id": str(c.segment_id), "previous": c.previous_text,
                    "new": c.new_text, "actor": str(c.corrected_by),
                    "created_at": c.created_at.isoformat() if c.created_at else None} for c in corrections],
                "speakers": [{"id": str(s.id), "label": s.label, "name": s.display_name}
                             for s in transcripts_repo.speakers_for_order(db, order.id)],
            }
        count = store_draft(db, order.id, result, replace_stub=replace_stub, force=force)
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
