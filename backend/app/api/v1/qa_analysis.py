"""Administrator task quality analysis and review."""

import uuid

from fastapi import APIRouter

from app.security.rbac import CurrentAdmin, DbSession, require_permission
from app.services import qa_analysis

router = APIRouter(prefix="/admin/qa-tasks", tags=["QA analysis"])


@router.get("", dependencies=[require_permission("qa.view")])
def tasks(_: CurrentAdmin, db: DbSession):
    return qa_analysis.task_rows(db)


@router.get("/{task_id}", dependencies=[require_permission("qa.view")])
def review(task_id: uuid.UUID, admin: CurrentAdmin, db: DbSession):
    return qa_analysis.review_task(db, admin, task_id)
