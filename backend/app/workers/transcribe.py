"""Celery task: produce the AI draft for one transcription job."""

import uuid

from app.ai.pipeline import run_job
from app.core.adapters.transcription import AiNotPermitted
from app.repositories.session import get_sessionmaker
from app.workers.celery_app import celery_app


@celery_app.task(
    name="transcribe.run",
    autoretry_for=(ConnectionError, TimeoutError),
    retry_backoff=True,
    max_retries=3,
)
def transcribe(job_id: str) -> None:
    with get_sessionmaker()() as db:
        try:
            run_job(db, uuid.UUID(job_id))
        except AiNotPermitted:
            # Consent or model gate failed: recorded on the job, never retried.
            return
