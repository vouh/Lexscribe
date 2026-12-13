"""Per-matter glossary. Workers read the terms of orders they are assigned to; it also feeds editor autocomplete."""

import uuid

from sqlalchemy.orm import Session

from app.models import User
from app.repositories import transcripts as transcripts_repo
from app.schemas.worker import GlossaryTermOut
from app.services import assignments


def terms_for_assignment(db: Session, worker: User, assignment_id: uuid.UUID) -> list[GlossaryTermOut]:
    a = assignments.get_scoped(db, worker, assignment_id)
    assignments.require_content_access(a)
    return [GlossaryTermOut.model_validate(t) for t in transcripts_repo.glossary_for_order(db, a.order_id)]
