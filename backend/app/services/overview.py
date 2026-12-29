"""Worker Overview page: one call that assembles the dashboard KPIs from real records."""

from collections import Counter
from datetime import UTC, datetime, timedelta

from sqlalchemy.orm import Session

from app.models import User
from app.models.enums import AssignmentStatus
from app.schemas.worker import CompletedAssignmentOut, DailyOutput, OverviewOut
from app.services import assignments, earnings, eligibility, reviews

ACTIVE = (AssignmentStatus.IN_PROGRESS, AssignmentStatus.RETURNED)
OPEN = (AssignmentStatus.OFFERED, AssignmentStatus.WAITING_APPROVAL, *ACTIVE, AssignmentStatus.SUBMITTED_QA)


def _aware(dt: datetime) -> datetime:
    return dt if dt.tzinfo else dt.replace(tzinfo=UTC)


def overview(db: Session, worker: User) -> OverviewOut:
    now = datetime.now(UTC)
    scope = db.info.get("site_month")
    if scope and scope.historical:
        now = scope.upper - timedelta(microseconds=1)
    rows = assignments.list_for_worker(db, worker)  # the worker's own jobs, for the figures
    board = [a for a in assignments.task_board(db, worker) if a.status in OPEN]  # same list as the Tasks page
    board_out = assignments.to_out(db, board, worker)
    out = assignments.to_out(db, rows)
    by_id = {a.id: a for a in out}
    completed = sorted(
        (a for a in rows if a.status == AssignmentStatus.COMPLETED),
        key=lambda a: (_aware(a.completed_at or a.submitted_at or a.created_at), str(a.id)),
        reverse=True,
    )[:5]

    # Audio submitted per day over the last 7 days (UTC dates; the UI shows local labels).
    days = [(now - timedelta(days=i)).date() for i in range(6, -1, -1)]
    per_day = dict.fromkeys(days, 0)
    for a in rows:
        if a.submitted_at and _aware(a.submitted_at).date() in per_day:
            per_day[_aware(a.submitted_at).date()] += by_id[a.id].audio_seconds

    profile = worker.worker_profile
    earnings_summary = earnings.earnings_for(db, worker).summary
    return OverviewOut(
        full_name=worker.full_name,
        active_jobs=sum(1 for a in rows if a.status in ACTIVE),
        offers=sum(1 for a in board_out if a.status == AssignmentStatus.OFFERED),
        audio_seconds_7d=sum(per_day.values()),
        quality=reviews.quality_for(db, worker),
        earnings_this_month=earnings_summary.this_month,
        earnings_currency=earnings_summary.currency,
        status_counts=dict(Counter(a.status.value for a in rows)),
        daily_output=[DailyOutput(date=d.isoformat(), audio_minutes=round(s / 60, 1)) for d, s in per_day.items()],
        assignments=board_out,
        recent_completed_tasks=[CompletedAssignmentOut(**by_id[a.id].model_dump(), completed_at=a.completed_at) for a in completed],
        latest_reviews=reviews.reviews_for_worker(db, worker, limit=3),
        clearance_level=profile.clearance_level if profile else None,
        csr_eligible=bool(profile and profile.csr_eligible),
        blockers=eligibility.profile_blockers(profile, now) + eligibility.compulsory_blockers(db, worker),
    )
