"""Celery app — same codebase as the API, run as the worker process."""

from celery import Celery

from app.core.config import get_settings

settings = get_settings()
from app.monitoring import start, validate_production

validate_production(settings)
start("worker")

celery_app = Celery("lexscribe", broker=settings.redis_url, backend=settings.redis_url, include=["app.workers.transcribe", "app.workers.notifications"])
celery_app.conf.task_acks_late = True
# Fail fast when Redis is down: requests queue emails after they commit.
celery_app.conf.broker_transport_options = {"socket_connect_timeout": 2}
celery_app.conf.beat_schedule = {
    "retention-preview": {"task": "privacy.retention", "schedule": 86400.0},
    "audit-archive": {"task": "audit.archive", "schedule": 3600.0},
    "assessment-deadlines": {"task": "assessments.expire", "schedule": 30.0},
    "notification-outbox": {"task": "notify.flush_outbox", "schedule": 60.0},
    "reminders": {"task": "notify.reminders", "schedule": 900.0},
    "payment-recovery": {"task": "payments.recover", "schedule": 300.0},
    "settlement": {"task": "orders.settle", "schedule": 3600.0},
}
