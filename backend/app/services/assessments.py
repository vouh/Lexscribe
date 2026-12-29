"""MCQ assessment lifecycle — admin builder + worker take/submit (WAP port)."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime
from decimal import Decimal

from sqlalchemy.orm import Session

from app import audit
from app.core.errors import Conflict, DomainError, NotFound
from app.models import User, WorkerProfile
from app.models.assessments import McqAssessmentSet, McqQuestion, McqResult, McqResultAnswer
from app.repositories import assessments as assessments_repo
from app.schemas.assessments import (
    AssessmentBuilderIn,
    AssessmentSetIn,
    AssessmentSetOut,
    AvailableAssessmentOut,
    GradeLedgerRow,
    McqResultOut,
    QuestionForWorkerOut,
)
from app.services import assessment_practical as practical
from app.services.assessment_marks import attempt_progress, require_marks_total_100


def _set_out(db: Session, s: McqAssessmentSet) -> AssessmentSetOut:
    qs = assessments_repo.questions(db, s.id)
    rcount = assessments_repo.result_count(db, s.id)
    return AssessmentSetOut(
        id=s.id,
        title=s.title,
        category=s.category,
        assessment_type=s.assessment_type,
        description=s.description or "",
        instructions=s.instructions or "",
        passing_score_pct=float(s.passing_score_pct),
        is_timed=s.is_timed,
        time_limit_minutes=s.time_limit_minutes,
        is_active=s.is_active,
        is_compulsory=s.is_compulsory,
        allow_retakes=s.allow_retakes,
        max_attempts=s.max_attempts,
        question_count=len(qs),
        result_count=int(rcount),
        marks_total=float(sum((q.marks for q in qs), Decimal(0))),
    )


def list_sets(db: Session) -> list[AssessmentSetOut]:
    return [_set_out(db, s) for s in assessments_repo.all_sets(db)]


def _validate_set(body: AssessmentSetIn) -> None:
    if body.category == "preshift" and (not body.is_timed or body.time_limit_minutes != 15):
        raise DomainError("Pre-shift assessments must be timed for 15 minutes", code="INVALID_PRESHIFT_ASSESSMENT")


def create_set(db: Session, admin: User, body: AssessmentSetIn) -> AssessmentSetOut:
    _validate_set(body)
    if body.is_active:
        raise DomainError("Add questions worth 100 marks before activating", code="no_questions")
    s = McqAssessmentSet(
        title=body.title,
        category=body.category,
        assessment_type=body.assessment_type,
        description=body.description,
        instructions=body.instructions,
        passing_score_pct=body.passing_score_pct,
        is_timed=body.is_timed,
        time_limit_minutes=body.time_limit_minutes if body.is_timed else None,
        is_active=body.is_active,
        is_compulsory=bool(body.is_compulsory),
        allow_retakes=body.allow_retakes,
        max_attempts=body.max_attempts,
        created_by=admin.id,
    )
    db.add(s)
    db.commit()
    db.refresh(s)
    return _set_out(db, s)


def update_set(db: Session, set_id: uuid.UUID, body: AssessmentSetIn) -> AssessmentSetOut:
    _validate_set(body)
    s = db.get(McqAssessmentSet, set_id)
    if not s:
        raise NotFound("Assessment not found")
    if body.assessment_type != s.assessment_type:
        raise DomainError("Create a new assessment to change its question type")
    if body.is_active:
        _questions_ready(db, s)
    s.title = body.title
    s.category = body.category
    s.description = body.description
    s.instructions = body.instructions
    s.passing_score_pct = body.passing_score_pct
    s.is_timed = body.is_timed
    s.time_limit_minutes = body.time_limit_minutes if body.is_timed else None
    s.is_active = body.is_active
    if body.is_compulsory is not None:
        s.is_compulsory = body.is_compulsory
    s.allow_retakes = body.allow_retakes
    s.max_attempts = body.max_attempts
    db.commit()
    db.refresh(s)
    return _set_out(db, s)


def save_builder(db: Session, set_id: uuid.UUID, body: AssessmentBuilderIn) -> AssessmentSetOut:
    """Save the settings and the whole ordered question list together."""
    s = db.get(McqAssessmentSet, set_id)
    if not s:
        raise NotFound("Assessment not found")
    if s.is_active:
        raise Conflict("Deactivate this assessment before changing it", code="ASSESSMENT_ACTIVE")
    existing = {q.id: q for q in assessments_repo.questions(db, set_id)}
    kept = [q.id for q in body.questions if q.id]
    if len(kept) != len(set(kept)) or not set(kept) <= set(existing):
        raise Conflict("These questions changed since you opened them. Reload the page.", code="QUESTIONS_CHANGED")
    for question_id in set(existing) - set(kept):
        db.delete(existing[question_id])
    for order, item in enumerate(body.questions, start=1):
        q = existing.get(item.id) if item.id else None
        if q is None:
            q = McqQuestion(assessment_set_id=set_id)
            db.add(q)
        q.prompt, q.options = item.prompt, [o.model_dump() for o in item.options]
        q.correct_option_key, q.marks, q.sort_order = item.correct_option_key, item.marks, order
        q.details = item.details.model_dump(mode="json")
    db.flush()
    practical.validate_questions(db, s, list_questions(db, set_id))
    return update_set(db, set_id, body)


def list_questions(db: Session, set_id: uuid.UUID) -> list[McqQuestion]:
    return assessments_repo.questions(db, set_id)


def _questions_ready(db: Session, s: McqAssessmentSet) -> list[McqQuestion]:
    qs = list_questions(db, s.id)
    if not qs:
        raise DomainError("This assessment has no questions yet.", code="no_questions")
    require_marks_total_100([q.marks for q in qs], label="Assessment")
    practical.validate_questions(db, s, qs, activating=True)
    return qs


def _current_result(db: Session, worker_id: uuid.UUID, source_id: uuid.UUID) -> McqResult | None:
    return assessments_repo.result_for(db, worker_id, source_id)


def available_for_worker(db: Session, worker: User) -> list[AvailableAssessmentOut]:
    sets = assessments_repo.active_sets(db)
    out: list[AvailableAssessmentOut] = []
    for s in sets:
        from app.services.preshift import permitted
        if not permitted(db,worker,s.id):
            continue
        qs = list_questions(db, s.id)
        try:
            require_marks_total_100([q.marks for q in qs])
        except DomainError:
            continue
        row = _current_result(db, worker.id, s.id)
        used = row.attempt_count if row else 0
        from sqlalchemy import select

        from app.models import AssessmentAttempt
        attempts=list(db.scalars(select(AssessmentAttempt).where(AssessmentAttempt.worker_id==worker.id,AssessmentAttempt.assessment_id==s.id)))
        restored=sum(a.restored for a in attempts)
        progress = attempt_progress(True, (s.max_attempts if s.allow_retakes else 1)+restored, max(used,max((a.number for a in attempts),default=0)))
        out.append(
            AvailableAssessmentOut(
                id=s.id,
                title=s.title,
                category=s.category,
                assessment_type=s.assessment_type,
                description=s.description or "",
                instructions=s.instructions or "",
                is_timed=s.is_timed,
                time_limit_minutes=s.time_limit_minutes,
                passing_score_pct=float(s.passing_score_pct),
                question_count=len(qs),
                best_score_pct=float(row.score_pct) if row and row.score_pct is not None else None,
                is_compulsory=s.is_compulsory,
                pending_review=bool(row and row.status == "pending_review" and not any(a.restored and a.result_id==row.id for a in attempts)),
                passed=row.passed if row else None,
                attempts=used,
                allow_retakes=s.allow_retakes,
                max_attempts=progress["cap"],
                retakes_remaining=progress["retakes_remaining"],
                can_attempt=progress["can_attempt"] and not (row and row.status == "pending_review" and not any(a.restored and a.result_id==row.id for a in attempts)),
                attempt_blocked_reason="Waiting for admin marking" if row and row.status == "pending_review" and not any(a.restored and a.result_id==row.id for a in attempts) else progress["blocked_reason"],
            )
        )
    return out


def questions_for_taking(db: Session, worker: User, set_id: uuid.UUID) -> list[QuestionForWorkerOut]:
    from app.services.preshift import permitted
    if not permitted(db,worker,set_id):raise NotFound("Assessment not found")
    s = db.get(McqAssessmentSet, set_id)
    if not s or not s.is_active:
        raise NotFound("Assessment not found or inactive")
    qs = _questions_ready(db, s)
    from app.services import assessment_attempts
    attempt = assessment_attempts.start(db, worker, s, qs)
    db.commit()
    return [practical.question_out(db, s, q) for q in assessment_attempts.questions(attempt)]


def submit(db: Session, worker: User, set_id: uuid.UUID, answers: dict[str, str], *, _expired=False) -> McqResultOut:
    from app.services.preshift import permitted
    if not _expired and not permitted(db,worker,set_id):raise NotFound("Assessment not found")
    s = db.get(McqAssessmentSet, set_id)
    if not s or (not s.is_active and not _expired):
        raise NotFound("Assessment not found or inactive")
    from app.services import assessment_attempts
    pending = assessment_attempts.latest(db, worker.id, set_id)
    qs = assessment_attempts.questions(pending) if pending and not pending.submitted_at else _questions_ready(db, s)
    attempt, qs, answers, expired = assessment_attempts.prepare(db, worker, s, qs, answers)
    if s.assessment_type != "mcq":
        if expired: answers = {str(q.id): answers.get(str(q.id), "(No answer saved)") or "(No answer saved)" for q in qs}
        result_out = practical.submit(db, worker, s, qs, answers, commit=False)
        attempt.result_id = result_out.id; attempt.submitted_at = datetime.now(UTC); attempt.answers = answers
        db.commit()
        return result_out
    earned = Decimal(0)
    graded: list[tuple[McqQuestion, str, bool]] = []
    for q in qs:
        selected = answers.get(str(q.id), "")
        is_correct = selected == q.correct_option_key
        if is_correct:
            earned += Decimal(q.marks)
        graded.append((q, selected, is_correct))

    score_pct = min(earned.quantize(Decimal("0.01")), Decimal("100.00"))
    passed = score_pct >= Decimal(s.passing_score_pct) and not any((q.details or {}).get("critical") and not correct for q, _, correct in graded)
    now = datetime.now(UTC)

    result = McqResult(worker_id=worker.id, assessment_set_id=set_id, source_id=set_id, title_snapshot=s.title,
        score_pct=score_pct, passed=passed, attempt_count=attempt.number, completed_at=now,
        passing_score_snapshot=s.passing_score_pct, category_snapshot=s.category,
        grading_snapshot={"critical_failures":[str(q.id) for q,_,correct in graded if (q.details or {}).get("critical") and not correct],"original_score":str(score_pct),"original_passed":passed})
    db.add(result); db.flush()
    attempt.result_id=result.id; attempt.submitted_at=now; attempt.answers=answers

    for q, selected, is_correct in graded:
        db.add(
            McqResultAnswer(
                mcq_result_id=result.id,
                question_id=q.id,
                selected_option_key=selected or "-",
                is_correct=is_correct,
                prompt_snapshot=q.prompt,
                options_snapshot=q.options,
                marks_snapshot=q.marks,
            )
        )

    # Wire eligibility gates for onboarding / pre-shift categories
    if passed:
        profile = db.get(WorkerProfile, worker.id)
        if profile is not None:
            if s.category == "onboarding":
                profile.onboarding_test_passed_at = now
            if s.category == "preshift":
                profile.last_assessment_passed_at = now

    db.commit()
    db.refresh(result)
    return practical.result_out(result)


def my_results(db: Session, worker: User) -> list[McqResultOut]:
    return [practical.result_out(row) for row in assessments_repo.results_for_worker(db, worker.id)]


def grade_ledger(db: Session) -> list[GradeLedgerRow]:
    rows = assessments_repo.ledger(db)
    return [
        GradeLedgerRow(
            result_id=r.id,
            source_id=r.source_id,
            title=r.title_snapshot or "Assessment",
            kind=r.assessment_type, status=r.status,
            worker_id=w.id,
            worker_display_name=w.full_name,
            score_pct=float(r.score_pct) if r.score_pct is not None else None,
            passed=r.passed,
            completed_at=r.completed_at,
        )
        for r, w in rows
    ]


def patch_score(db: Session, result_id: uuid.UUID, score_pct: Decimal, admin=None) -> McqResultOut:
    r = db.get(McqResult, result_id)
    if not r:
        raise NotFound("Result not found")
    if r.assessment_type != "mcq":
        raise DomainError("Mark the submitted answers using the review page")
    if score_pct < 0 or score_pct > 100:
        raise DomainError("Score must be between 0 and 100")
    previous = {"score":str(r.score_pct),"passed":r.passed,"at":datetime.now(UTC).isoformat(),"reviewer_id":str(admin.id) if admin else None}
    r.grading_snapshot = {**(r.grading_snapshot or {}), "adjustments":[*(r.grading_snapshot or {}).get("adjustments",[]),previous]}
    r.score_pct = score_pct
    passing = Decimal(70)
    if r.assessment_set_id:
        s = db.get(McqAssessmentSet, r.assessment_set_id)
        if s:
            passing = Decimal(s.passing_score_pct)
    r.passed = score_pct >= passing and not (r.grading_snapshot or {}).get("critical_failures")
    if r.passed:
        profile = db.get(WorkerProfile, r.worker_id)
        if profile and r.assessment_set_id:
            s = db.get(McqAssessmentSet, r.assessment_set_id)
            if s and s.category == "preshift":
                profile.last_assessment_passed_at = datetime.now(UTC)
            if s and s.category == "onboarding":
                profile.onboarding_test_passed_at = datetime.now(UTC)
    if admin:
        audit.record(db,actor_id=admin.id,action="assessment.score_adjusted",entity_type="assessment_result",entity_id=r.id,meta={"expert_id":str(r.worker_id),"previous":previous,"score":str(score_pct)})
    db.commit()
    db.refresh(r)
    return practical.result_out(r)


def average_assessment_score(db: Session, worker_id: uuid.UUID) -> float | None:
    rows = [row for row in assessments_repo.results_for_worker(db, worker_id) if row.score_pct is not None and row.status == "graded"]
    if not rows:
        return None
    return float(sum(Decimal(r.score_pct) for r in rows) / len(rows))
