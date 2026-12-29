"""Celery tasks: outgoing notification emails, scheduled reminders and order settlement."""

from app.core.adapters.email import send_email
from app.repositories.session import get_sessionmaker
from app.workers.celery_app import celery_app


@celery_app.task(name="notify.flush_outbox", ignore_result=True)
def flush_email_outbox() -> None:
    from app.services.email_outbox import flush

    with get_sessionmaker()() as db:
        flush(db)


@celery_app.task(name="notify.email", ignore_result=True, max_retries=3, default_retry_delay=60, bind=True)
def send_notification_email(self, message: dict) -> None:
    from app.services.notify import render_email

    html, text = render_email(message)
    result = send_email(
        to_email=message["to"], subject=message["title"], html=html, text=text, template=message["kind"]
    )
    # Address problems never succeed on retry; provider errors carry any other text.
    error = str(result.get("error") or "")
    if result["status"] == "failed" and not error.startswith(("Invalid email", "Cannot send")):
        raise self.retry()


@celery_app.task(name="notify.reminders", ignore_result=True)
def reminders() -> None:
    from app.services.notify import run_reminders

    with get_sessionmaker()() as db:
        run_reminders(db)


@celery_app.task(name="payments.recover", ignore_result=True)
def recover_payments() -> None:
    from app.payments.checkout import recover_payments

    with get_sessionmaker()() as db:
        recover_payments(db)


@celery_app.task(name="orders.settle", ignore_result=True)
def settle_orders() -> None:
    from app.services.delivery import settle_due

    with get_sessionmaker()() as db:
        settle_due(db)


@celery_app.task(name="assessments.expire", ignore_result=True)
def expire_assessments():
    from app.services.assessment_attempts import expire
    with get_sessionmaker()() as db:
        expire(db)


@celery_app.task(name="privacy.retention", ignore_result=True)
def retention_run():
    from app.services.retention import purge
    with get_sessionmaker()() as db:
        purge(db)

@celery_app.task(name="audit.archive", ignore_result=True)
def archive_audit():
    from app.core.config import get_settings
    from app.services.audit_archive import archive
    if not get_settings().audit_archive_bucket:
        return
    with get_sessionmaker()() as db:
        archive(db)
