"""Worker-triggered AI draft for a task (model chosen on the task details page)."""

from __future__ import annotations

import uuid

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app import audit
from app.ai.pipeline import draft_has_worker_edits, run_job
from app.core.adapters import transcription
from app.core.adapters.transcription import CANDIDATES, AiNotPermitted
from app.core.errors import Conflict, DomainError, NotFound
from app.models import TranscriptionJob, TranscriptSegment, User
from app.models.enums import AssignmentStatus, JobStatus
from app.repositories import orders as orders_repo
from app.schemas.worker import TranscriptionModelOut
from app.services import ai_controls, tasks

_RUNNABLE = frozenset({AssignmentStatus.IN_PROGRESS, AssignmentStatus.RETURNED})


def models_for_task(db: Session, worker: User, task_id: uuid.UUID) -> list[TranscriptionModelOut]:
    task = tasks.get_worker_task(db, worker, task_id)
    order = task.order
    installed = transcription.installed_keys()
    out: list[TranscriptionModelOut] = []
    for key, candidate in CANDIDATES.items():
        permitted = False
        if order.ai_authorized and ai_controls.worker_can_use_ai(db, worker) and key in installed:
            try:
                transcription.check_permitted(order, key)
                permitted = True
            except AiNotPermitted:
                permitted = False
        is_installed = key in installed
        out.append(
            TranscriptionModelOut(
                key=key,
                label=candidate.label,
                self_hosted=candidate.self_hosted,
                installed=is_installed,
                permitted=permitted,
                coming_soon=not is_installed,
            )
        )
    return out


def run_for_task(
    db: Session, worker: User, task_id: uuid.UUID, model_key: str, *, overwrite: bool = False
) -> tuple[str, int]:
    task = tasks.get_worker_task(db, worker, task_id)
    if task.worker_id is None:
        raise Conflict("Claim this task before running AI transcription")
    if task.status not in _RUNNABLE:
        raise Conflict("Start the task first, then choose a model to transcribe")

    order = task.order
    if not order.ai_authorized or not ai_controls.worker_can_use_ai(db, worker):
        from app.services.operational_alerts import alert
        alert(db, f"ai-off:{worker.id}:{order.id}", "An attempt was made to run assistance while it was disabled.", f"/admin/orders/{order.id}")
        audit.record(db, actor_id=worker.id, action="ai.off_attempt", entity_type="order", entity_id=order.id)
        db.commit()
        raise DomainError("AI is off for this task or your account — transcribe manually in the editor", code="AI_OFF")

    max_runs = int(getattr(order, "max_ai_runs", 3) or 3)
    used = int(getattr(order, "ai_runs_used", 0) or 0)
    if used >= max_runs:
        raise DomainError(
            f"AI run limit reached ({used}/{max_runs}). Ask an admin to raise max AI runs for this order.",
            code="AI_RUN_LIMIT",
        )

    # Segment-first: the worker marks who speaks when, then AI fills in the words.
    skeleton = list(db.scalars(select(TranscriptSegment).where(
        TranscriptSegment.order_id == order.id, TranscriptSegment.segment_type == "dialogue",
        TranscriptSegment.source.in_(("manual", "aligned")))))  # fmt: skip
    if not skeleton:
        raise DomainError("Mark the speaker changes first, then run AI to fill in the words.", code="SEGMENTS_REQUIRED")
    unnamed = sum(s.speaker_id is None for s in skeleton)
    if unnamed:
        raise DomainError(f"Choose the speaker for {unnamed} segment(s) before running AI.", code="SPEAKERS_REQUIRED")

    # Decision 17B: re-run without confirmation only when the draft was never edited.
    # With overwrite=True (worker confirmed in UI), replace the edited draft.
    has_edits = draft_has_worker_edits(db, order.id)
    sources = set(db.scalars(select(TranscriptSegment.source).where(TranscriptSegment.order_id == order.id)))
    first_timeline = "manual" in sources and not sources.intersection({"ai", "aligned", "legacy"})
    if has_edits and not overwrite and not first_timeline:
        raise DomainError(
            "This transcript already has your edits. Confirm Replace with AI draft to discard them and run AI again.",
            code="AI_RERUN_BLOCKED",
        )

    try:
        transcription.check_permitted(order, model_key)
    except AiNotPermitted as exc:
        raise DomainError(str(exc), code="AI_NOT_PERMITTED") from exc

    if model_key not in transcription.installed_keys():
        raise DomainError(f"{CANDIDATES[model_key].label} is not installed yet", code="MODEL_NOT_INSTALLED")

    media = orders_repo.latest_original_media(db, order.id)
    if media is None:
        raise NotFound("No recording found for this task")

    job = TranscriptionJob(
        id=uuid.uuid4(),
        order_id=order.id,
        media_file_id=media.id,
        model_used=model_key,
        status=JobStatus.QUEUED,
    )
    db.add(job)
    db.commit()

    try:
        run_job(db, job.id, replace_stub=True, force=overwrite and has_edits and not first_timeline)
    except Exception as exc:
        msg = str(exc)
        if "expert corrections" in msg or "reviewed segments" in msg:
            raise DomainError(
                "This transcript already has your edits. Confirm Replace with AI draft to discard them and run AI again.",
                code="AI_RERUN_BLOCKED",
            ) from exc
        raise DomainError(f"Transcription failed: {exc}", code="TRANSCRIBE_FAILED") from exc

    if overwrite and has_edits:
        audit.record(
            db,
            actor_id=worker.id,
            action="ai.draft_overwrite_confirmed",
            entity_type="order",
            entity_id=order.id,
            meta={"model": model_key, "previous_runs": used},
        )

    order.ai_runs_used = used + 1
    db.commit()

    count = db.scalar(
        select(func.count()).select_from(TranscriptSegment).where(TranscriptSegment.order_id == order.id)
    )
    return model_key, int(count or 0)
