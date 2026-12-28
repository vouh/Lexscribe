"""Admin-only audio uploads and manual assessment marking."""

import uuid

from fastapi import APIRouter

from app.schemas.assessments import ManualGradeIn
from app.schemas.production import UploadIn
from app.security.rbac import CurrentAdmin, DbSession, require_permission
from app.services import assessment_practical

router = APIRouter(prefix="/admin/assessment-practical", tags=["assessments"])


@router.post("/{set_id}/audio", dependencies=[require_permission("assessments.edit")])
def upload_audio(set_id: uuid.UUID, body: UploadIn, admin: CurrentAdmin, db: DbSession):
    return assessment_practical.initiate_audio(db, admin, set_id, body)


@router.post("/{set_id}/audio/{audio_id}/complete", dependencies=[require_permission("assessments.edit")])
def check_audio(set_id: uuid.UUID, audio_id: uuid.UUID, admin: CurrentAdmin, db: DbSession):
    return assessment_practical.complete_audio(db, admin, set_id, audio_id)


@router.get("/{set_id}/audio/{audio_id}", dependencies=[require_permission("assessments.view")])
def audio_preview(set_id: uuid.UUID, audio_id: uuid.UUID, _: CurrentAdmin, db: DbSession):
    return assessment_practical.audio_out(assessment_practical.audio_for(db, set_id, audio_id))


@router.get("/results/{result_id}", dependencies=[require_permission("assessments.view")])
def submission(result_id: uuid.UUID, _: CurrentAdmin, db: DbSession):
    return assessment_practical.submission_detail(db, result_id)


@router.post("/results/{result_id}/grade", dependencies=[require_permission("assessments.grade")])
def grade_submission(result_id: uuid.UUID, body: ManualGradeIn, admin: CurrentAdmin, db: DbSession):
    return assessment_practical.grade(db, admin, result_id, body)
