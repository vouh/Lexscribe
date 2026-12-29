"""Deadline enforcement lives on the server; late requests cannot change saved answers."""
import uuid
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from types import SimpleNamespace

from sqlalchemy import select

from app.core.errors import Conflict, NotFound
from app.models import AssessmentAttempt, User
from app.repositories import assessments as repo
from app.services.assessment_marks import attempt_progress


def aware(value):return value.replace(tzinfo=UTC) if value.tzinfo is None else value

def latest(db,worker_id,set_id):
    return db.scalar(select(AssessmentAttempt).where(AssessmentAttempt.worker_id==worker_id,AssessmentAttempt.assessment_id==set_id).order_by(AssessmentAttempt.number.desc()).limit(1).with_for_update())

def start(db,worker,assessment,questions):
    scope=db.info.get("site_month")
    if scope and scope.historical:raise Conflict("Switch to the current month to start an assessment")
    db.scalar(select(User).where(User.id==worker.id).with_for_update())
    row=latest(db,worker.id,assessment.id)
    if row and row.submitted_at is None:return row
    previous=repo.result_for(db,worker.id,assessment.id)
    if previous and previous.status=="pending_review" and not (row and row.restored):raise Conflict("Your last attempt is waiting for marking")
    used=max(row.number if row else 0, previous.attempt_count if previous else 0)
    restored=sum(1 for a in db.scalars(select(AssessmentAttempt).where(AssessmentAttempt.worker_id==worker.id,AssessmentAttempt.assessment_id==assessment.id,AssessmentAttempt.restored.is_(True))))
    progress=attempt_progress(True,(assessment.max_attempts if assessment.allow_retakes else 1)+restored,max(0,used))
    if not progress['can_attempt']:raise Conflict(progress['blocked_reason'] or "No attempts remaining")
    now=datetime.now(UTC)
    snapshot=[{"id":str(q.id),"prompt":q.prompt,"options":q.options,"correct_option_key":q.correct_option_key,"marks":str(q.marks),"sort_order":q.sort_order,"details":q.details or {}} for q in questions]
    row=AssessmentAttempt(worker_id=worker.id,assessment_id=assessment.id,number=(row.number+1 if row else 1),started_at=now,deadline=now+timedelta(minutes=assessment.time_limit_minutes) if assessment.is_timed else None,question_snapshot=snapshot,answers={},segments={})
    db.add(row);db.flush();return row

def questions(row):
    return [SimpleNamespace(**{**q,"id":uuid.UUID(q['id']),"marks":Decimal(q['marks'])}) for q in row.question_snapshot]

def public(row):
    return {"id":str(row.id),"number":row.number,"started_at":row.started_at,"deadline":row.deadline,"submitted_at":row.submitted_at,"answers":row.answers,"segments":row.segments,"result_id":str(row.result_id) if row.result_id else None}

def prepare(db,worker,assessment,questions_live,answers):
    row=latest(db,worker.id,assessment.id)
    if row is None:
        if assessment.is_timed:raise Conflict("Start the assessment before submitting",code="ATTEMPT_NOT_STARTED")
        row=start(db,worker,assessment,questions_live)
    if row.submitted_at:raise Conflict("This attempt has already been submitted")
    expired=bool(row.deadline and aware(row.deadline)<=datetime.now(UTC))
    return row,questions(row),dict(row.answers if expired else answers),expired

def save(db,worker,set_id,answers,segments):
    row=latest(db,worker.id,set_id)
    if row is None:raise NotFound("Start the assessment first")
    if row.submitted_at:raise Conflict("This attempt is already submitted")
    if row.deadline and aware(row.deadline)<=datetime.now(UTC):
        from app.services import assessments
        assessments.submit(db,worker,set_id,{},_expired=True)
        return public(row)
    permitted={q['id'] for q in row.question_snapshot}
    if set(answers)-permitted or set(segments)-permitted:raise Conflict("Answers must belong to this assessment")
    row.answers=answers;row.segments=segments;db.commit();return public(row)

def expire(db):
    from app.services import assessments
    ids=list(db.scalars(select(AssessmentAttempt.id).where(AssessmentAttempt.submitted_at.is_(None),AssessmentAttempt.deadline<=datetime.now(UTC))))
    done=0
    for identity in ids:
        try:
            row=db.get(AssessmentAttempt,identity)
            assessments.submit(db,db.get(User,row.worker_id),row.assessment_id,{},_expired=True);done+=1
        except Exception:
            db.rollback()
            import logging
            logging.getLogger(__name__).exception("Assessment expiry failed for %s",identity)
    return done
