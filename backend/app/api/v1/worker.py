"""Worker Dashboard API (Transcriber / Proofreader / Certifier). Thin door: all logic lives in services."""

import uuid

from fastapi import APIRouter

from app.schemas.assessments import (
    AvailableAssessmentOut,
    McqResultOut,
    McqSubmissionIn,
    QuestionForWorkerOut,
)
from app.schemas.leaderboard import LeaderboardRowOut
from app.schemas.worker import (
    AssignmentOut,
    DeclineIn,
    EarningsOut,
    GlossaryTermOut,
    OverviewOut,
    ProfileOut,
    ProfileUpdate,
    QaFeedbackOut,
    QaReviewIn,
    QaReviewOut,
    SegmentCreate,
    SegmentOut,
    SegmentPatch,
    SpeakerIn,
    SpeakerOut,
    SpeakerUpdate,
    SubmitIn,
    SubmitOut,
    WorkspaceOut,
)
from app.security.rbac import CurrentWorker, DbSession
from app.services import (
    assessments,
    assignments,
    earnings,
    glossary,
    leaderboard,
    overview,
    profile,
    reviews,
    tasks,
    transcripts,
    work_history,
)

router = APIRouter(prefix="/worker", tags=["worker"])


@router.get("/overview", response_model=OverviewOut)
def get_overview(worker: CurrentWorker, db: DbSession) -> OverviewOut:
    return overview.overview(db, worker)


# ---- Queue ----


@router.get("/tasks", response_model=list[AssignmentOut])
def list_tasks(worker: CurrentWorker, db: DbSession) -> list[AssignmentOut]:
    from app.repositories import assignments as assignments_repo

    # Super admins see the full task board; workers only see open + their own.
    # Compare by value so reload / StrEnum identity quirks never hide the board.
    rows = (
        assignments_repo.all_tasks(db)
        if str(getattr(worker.role, "value", worker.role)) == "super_admin"
        else assignments_repo.tasks_for_worker(db, worker.id)
    )
    return assignments.to_out(db, rows)


@router.get("/tasks/{task_id}", response_model=AssignmentOut)
def get_task(task_id: uuid.UUID, worker: CurrentWorker, db: DbSession) -> AssignmentOut:
    return assignments.to_out(db, [tasks.get_worker_task(db, worker, task_id)])[0]


@router.post("/tasks/{task_id}/claim", response_model=AssignmentOut)
def claim_task(task_id: uuid.UUID, worker: CurrentWorker, db: DbSession) -> AssignmentOut:
    return assignments.to_out(db, [tasks.claim_task(db, worker, task_id)])[0]


@router.get("/assignments", response_model=list[AssignmentOut])
def list_assignments(worker: CurrentWorker, db: DbSession) -> list[AssignmentOut]:
    return assignments.to_out(db, assignments.list_for_worker(db, worker))


@router.post("/assignments/{assignment_id}/accept", response_model=AssignmentOut)
def accept_assignment(assignment_id: uuid.UUID, worker: CurrentWorker, db: DbSession) -> AssignmentOut:
    return assignments.to_out(db, [assignments.accept(db, worker, assignment_id)])[0]


@router.post("/assignments/{assignment_id}/decline", response_model=AssignmentOut)
def decline_assignment(
    assignment_id: uuid.UUID, body: DeclineIn, worker: CurrentWorker, db: DbSession
) -> AssignmentOut:
    return assignments.to_out(db, [assignments.decline(db, worker, assignment_id, body.reason)])[0]


@router.post("/assignments/{assignment_id}/submit", response_model=SubmitOut)
def submit_assignment(assignment_id: uuid.UUID, body: SubmitIn, worker: CurrentWorker, db: DbSession) -> SubmitOut:
    a, tags = assignments.submit(db, worker, assignment_id, body.verification_declared)
    return SubmitOut(
        assignment=assignments.to_out(db, [a])[0], sensitive_index_empty=tags == 0, sensitive_tag_count=tags
    )


# ---- Editor ----


@router.get("/assignments/{assignment_id}/workspace", response_model=WorkspaceOut)
def get_workspace(assignment_id: uuid.UUID, worker: CurrentWorker, db: DbSession) -> WorkspaceOut:
    return transcripts.workspace(db, worker, assignment_id)


@router.post("/assignments/{assignment_id}/segments", response_model=SegmentOut, status_code=201)
def create_segment(
    assignment_id: uuid.UUID, body: SegmentCreate, worker: CurrentWorker, db: DbSession
) -> SegmentOut:
    return transcripts.create_segment(db, worker, assignment_id, body)


@router.patch("/segments/{segment_id}", response_model=SegmentOut)
def autosave_segment(segment_id: uuid.UUID, body: SegmentPatch, worker: CurrentWorker, db: DbSession) -> SegmentOut:
    return transcripts.autosave(db, worker, segment_id, body)


@router.post("/assignments/{assignment_id}/speakers", response_model=SpeakerOut, status_code=201)
def add_speaker(assignment_id: uuid.UUID, body: SpeakerIn, worker: CurrentWorker, db: DbSession) -> SpeakerOut:
    return transcripts.add_speaker(db, worker, assignment_id, body)


@router.patch("/speakers/{speaker_id}", response_model=SpeakerOut)
def rename_speaker(speaker_id: uuid.UUID, body: SpeakerUpdate, worker: CurrentWorker, db: DbSession) -> SpeakerOut:
    return transcripts.rename_speaker(db, worker, speaker_id, body.display_name)


@router.get("/assignments/{assignment_id}/glossary", response_model=list[GlossaryTermOut])
def get_glossary(assignment_id: uuid.UUID, worker: CurrentWorker, db: DbSession) -> list[GlossaryTermOut]:
    return glossary.terms_for_assignment(db, worker, assignment_id)


# ---- QA ----


@router.get("/qa-reviews", response_model=QaFeedbackOut)
def get_qa_feedback(worker: CurrentWorker, db: DbSession) -> QaFeedbackOut:
    return QaFeedbackOut(quality=reviews.quality_for(db, worker), reviews=reviews.reviews_for_worker(db, worker))


@router.post("/assignments/{assignment_id}/qa-review", response_model=QaReviewOut, status_code=201)
def submit_qa_review(
    assignment_id: uuid.UUID, body: QaReviewIn, worker: CurrentWorker, db: DbSession
) -> QaReviewOut:
    return reviews.submit_review(db, worker, assignment_id, body)


# ---- Earnings & profile ----


@router.get("/earnings", response_model=EarningsOut)
def get_earnings(worker: CurrentWorker, db: DbSession) -> EarningsOut:
    return earnings.earnings_for(db, worker)


@router.get("/profile", response_model=ProfileOut)
def get_profile(worker: CurrentWorker, db: DbSession) -> ProfileOut:
    return profile.get_profile(db, worker)


@router.patch("/profile", response_model=ProfileOut)
def update_profile(body: ProfileUpdate, worker: CurrentWorker, db: DbSession) -> ProfileOut:
    return profile.update_profile(db, worker, body)


# ---- Assessments (ops plan §08 pre-shift / onboarding) ----


@router.get("/assessments/available", response_model=list[AvailableAssessmentOut])
def list_available_assessments(worker: CurrentWorker, db: DbSession) -> list[AvailableAssessmentOut]:
    return assessments.available_for_worker(db, worker)


@router.get("/assessments/{set_id}/take", response_model=list[QuestionForWorkerOut])
def take_assessment(set_id: uuid.UUID, worker: CurrentWorker, db: DbSession) -> list[QuestionForWorkerOut]:
    return assessments.questions_for_taking(db, worker, set_id)


@router.post("/assessments/{set_id}/submit", response_model=McqResultOut, status_code=201)
def submit_assessment(
    set_id: uuid.UUID, body: McqSubmissionIn, worker: CurrentWorker, db: DbSession
) -> McqResultOut:
    return assessments.submit(db, worker, set_id, body.answers)


@router.get("/assessments/results/mine", response_model=list[McqResultOut])
def my_assessment_results(worker: CurrentWorker, db: DbSession) -> list[McqResultOut]:
    return assessments.my_results(db, worker)


# ---- Leaderboard ----


@router.get("/leaderboard", response_model=list[LeaderboardRowOut])
def get_leaderboard(worker: CurrentWorker, db: DbSession) -> list[LeaderboardRowOut]:
    return [
        LeaderboardRowOut.model_validate(r)
        for r in leaderboard.build(db, viewer=worker)
    ]


@router.get("/leaderboard/me", response_model=LeaderboardRowOut | None)
def get_my_rank(worker: CurrentWorker, db: DbSession) -> LeaderboardRowOut | None:
    r = leaderboard.me(db, worker)
    if not r:
        return None
    return LeaderboardRowOut.model_validate(r)


# ---- Work history (transcription assignments — not RDP sessions) ----


@router.get("/work-history")
def get_work_history(worker: CurrentWorker, db: DbSession, limit: int = 50, offset: int = 0) -> list[dict]:
    return work_history.list_for_worker(db, worker, limit=limit, offset=offset)


# ---- Wallet ----


@router.get("/wallet")
def get_wallet(worker: CurrentWorker, db: DbSession) -> dict:
    from app.services import wallets

    return wallets.me(db, worker)


@router.get("/wallet/transactions")
def get_wallet_transactions(worker: CurrentWorker, db: DbSession, limit: int = 200) -> list[dict]:
    from app.services import wallets

    wallets.get_or_create_wallet(db, worker.id)
    db.commit()
    return wallets.list_transactions(db, worker.id, limit=limit)


# ---- Resources (notes / guides authored by admins) ----


@router.get("/resources")
def list_resources(_: CurrentWorker, db: DbSession) -> list:
    from app.services import resources

    return resources.list_published(db)
