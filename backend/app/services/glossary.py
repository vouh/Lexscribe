"""Per-matter glossary. Shown on task details and in the editor; tied to the order/assignment."""

import uuid

from sqlalchemy.orm import Session

from app.models import User
from app.repositories import transcripts as transcripts_repo
from app.schemas.worker import GlossaryTermOut
from app.services import tasks
from app.services import assignments


def terms_for_assignment(db: Session, worker: User, assignment_id: uuid.UUID) -> list[GlossaryTermOut]:
    # Same visibility as task details (own / open claimable / super-admin oversight).
    a = tasks.get_worker_task(db, worker, assignment_id)
    assignments.require_content_access(a)
    if a.worker_id != worker.id and str(worker.role) not in {"admin", "super_admin"}:
        from app.core.errors import NotFound
        raise NotFound("Assignment not found")
    return [GlossaryTermOut.model_validate(t) for t in transcripts_repo.glossary_for_order(db, a.order_id)]
