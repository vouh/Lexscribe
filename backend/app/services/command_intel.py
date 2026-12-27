"""Trimmed CEO / operations command intel for LexScribe admin (no RDP/payroll sessions)."""

from __future__ import annotations

from sqlalchemy.orm import Session

from app.models import User
from app.models.enums import AssignmentStatus, UserRole, VerificationStatus
from app.repositories import assignments as assignments_repo
from app.repositories import orders as orders_repo
from app.repositories import users as users_repo
from app.services import leaderboard, reviews


def snapshot(db: Session) -> dict:
    workers = users_repo.active_workers(db)
    active_roster = len(workers)

    in_progress = assignments_repo.count_by_status(db, AssignmentStatus.IN_PROGRESS)
    in_qa = assignments_repo.count_by_status(db, AssignmentStatus.SUBMITTED_QA)
    offered = assignments_repo.count_by_status(db, AssignmentStatus.OFFERED)
    completed = assignments_repo.count_by_status(db, AssignmentStatus.COMPLETED)

    verified = users_repo.count_profiles(db, VerificationStatus.VERIFIED)
    pending_verify = users_repo.count_profiles(db, VerificationStatus.PENDING)

    qa_scores: list[float] = []
    for w in workers:
        q = reviews.quality_for(db, w)
        if q.index is not None:
            qa_scores.append(float(q.index))
    avg_quality = round(sum(qa_scores) / len(qa_scores), 1) if qa_scores else None

    open_orders = orders_repo.count_all(db)

    # Admin viewer so top workers show real names
    admin_view = User(
        role=UserRole.ADMIN, email="-", full_name="Admin", username="Admin", auth_provider_id="-"
    )
    top_named = [
        {
            "rank": r.rank,
            "display_name": r.display_name,
            "composite": r.composite,
            "qa_index": r.qa_index,
            "assessment_score": r.assessment_score,
        }
        for r in leaderboard.build(db, viewer=admin_view, limit=5)
    ]

    return {
        "active_roster": active_roster,
        "assignments_in_progress": int(in_progress),
        "assignments_in_qa": int(in_qa),
        "assignments_offered": int(offered),
        "assignments_completed": int(completed),
        "workers_verified": int(verified),
        "workers_pending_verification": int(pending_verify),
        "avg_quality_index": avg_quality,
        "orders_total": int(open_orders),
        "top_workers": top_named,
        "alarms": _alarms(
            pending_verify=int(pending_verify),
            in_qa=int(in_qa),
            offered=int(offered),
            avg_quality=avg_quality,
        ),
    }


def _alarms(*, pending_verify: int, in_qa: int, offered: int, avg_quality: float | None) -> list[dict]:
    alarms: list[dict] = []
    if pending_verify > 0:
        alarms.append(
            {
                "severity": "warning",
                "code": "pending_verification",
                "message": f"{pending_verify} worker profile(s) awaiting verification",
            }
        )
    if in_qa > 10:
        alarms.append(
            {
                "severity": "warning",
                "code": "aged_qa_queue",
                "message": f"{in_qa} assignments sitting in QA review",
            }
        )
    if offered > 20:
        alarms.append(
            {
                "severity": "info",
                "code": "unclaimed_offers",
                "message": f"{offered} open job offers waiting for acceptance",
            }
        )
    if avg_quality is not None and avg_quality < 80:
        alarms.append(
            {
                "severity": "critical",
                "code": "quality_dip",
                "message": f"Average quality index is {avg_quality}% — review training / assessments",
            }
        )
    return alarms
