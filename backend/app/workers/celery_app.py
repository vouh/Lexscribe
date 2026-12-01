"""Celery app — same codebase as the API, run as the worker process."""

from celery import Celery

from app.core.config import get_settings

settings = get_settings()

celery_app = Celery("lexscribe", broker=settings.redis_url, backend=settings.redis_url)
celery_app.conf.task_acks_late = True
# Task modules to add: transcribe, scan (ClamAV), render (DOCX/PDF), notify (Resend)
