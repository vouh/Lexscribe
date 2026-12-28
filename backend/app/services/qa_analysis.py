"""Task-based quality review queue; old scores never stand in for current checks."""

from sqlalchemy import select
from sqlalchemy.orm import joinedload

from app.core.errors import NotFound
from app.models import Assignment, QaReview, TranscriptSegment
from app.models.enums import AssignmentRole, AssignmentStatus
from app.models.production import FormatReport
from app.services.redaction_workflow import current_hash

REVIEW_STATUSES = (AssignmentStatus.SUBMITTED_QA, AssignmentStatus.RETURNED, AssignmentStatus.COMPLETED)


def task_rows(db, task_id=None):
    query = select(Assignment).options(joinedload(Assignment.order), joinedload(Assignment.worker)).where(
        Assignment.role.in_((AssignmentRole.TRANSCRIBER, AssignmentRole.PROOFREADER)),
        Assignment.status.in_(REVIEW_STATUSES),
    )
    if task_id:
        query = query.where(Assignment.id == task_id)
    tasks = db.scalars(query.order_by(Assignment.submitted_at.desc().nullslast(), Assignment.created_at.desc())).all()
    if not tasks:
        return []
    order_ids = {task.order_id for task in tasks}
    reviews = db.scalars(select(QaReview).join(Assignment, Assignment.id == QaReview.assignment_id)
                        .where(Assignment.order_id.in_(order_ids))
                        .order_by(QaReview.created_at.desc(), QaReview.id.desc())).all()
    assignment_reviews, order_reviews = {}, {}
    for review in reviews:
        assignment_reviews.setdefault(review.assignment_id, review)
        order_reviews.setdefault(review.assignment.order_id, review)
    reports = db.scalars(select(FormatReport).where(FormatReport.order_id.in_(order_ids))
                        .order_by(FormatReport.created_at.desc(), FormatReport.id.desc())).all()
    report_by_order = {}
    for report in reports:
        report_by_order.setdefault(report.order_id, report)
    segments = db.scalars(select(TranscriptSegment).where(TranscriptSegment.order_id.in_(order_ids))).all()
    flags = {}
    for segment in segments:
        if segment.flagged:
            flags[segment.order_id] = flags.get(segment.order_id, 0) + 1
    orders = {task.order_id: task.order for task in tasks}
    hashes = {order_id: current_hash(db, order) for order_id, order in orders.items()}
    from app.services.intake import document_only

    documents = {order_id for order_id, order in orders.items() if document_only(db, order)}
    rows = []
    for task in tasks:
        review = assignment_reviews.get(task.id) if task.role == AssignmentRole.TRANSCRIBER else order_reviews.get(task.order_id)
        report = report_by_order.get(task.order_id)
        quality = None if review is None else {
            "score": float(review.score) if review.score is not None else None,
            "outcome": review.outcome.value,
            "current": review.source_hash == hashes[task.order_id],
            "accuracy": float(review.accuracy) if review.accuracy is not None else None,
            "formatting": float(review.formatting) if review.formatting is not None else None,
            "verification": float(review.verification) if review.verification is not None else None,
            "first_pass": float(review.first_pass) if review.first_pass is not None else None,
            "errors": review.error_categories or {}, "critical_errors": review.critical_errors,
            "notes": review.notes, "reviewed_at": review.created_at,
        }
        rows.append({
            "id": str(task.id), "order_id": str(task.order_id), "reference": task.order.reference,
            "name": task.order.matter_name or task.order.reference,
            "worker": task.worker.full_name if task.worker else None,
            "role": task.role.value, "status": task.status.value,
            "submitted_at": task.submitted_at, "quality": quality,
            "flags": flags.get(task.order_id, 0),
            "document_work": task.order_id in documents,
            "format_check": None if report is None else {
                "ok": bool(report.result.get("ok")), "current": report.source_hash == hashes[task.order_id],
                "issues": report.result.get("issues", []),
            },
            "can_finalize": task.role == AssignmentRole.PROOFREADER and task.status == AssignmentStatus.SUBMITTED_QA,
        })
    return rows


def review_task(db, user, task_id):
    rows = task_rows(db, task_id)
    if not rows:
        raise NotFound("Task is not available for quality review")
    from app.services.transcripts import workspace

    return {"task": rows[0], "workspace": workspace(db, user, task_id).model_dump(mode="json")}
