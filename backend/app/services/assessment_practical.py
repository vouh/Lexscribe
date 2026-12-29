"""Private assessment audio and human-marked written/transcript answers."""

import uuid
from datetime import UTC, datetime
from decimal import Decimal

from sqlalchemy import select

from app import audit
from app.core.config import get_settings
from app.core.errors import Conflict, DomainError, NotFound
from app.models import AssessmentAudio, McqAssessmentSet, McqResult, McqResultAnswer, User, WorkerProfile
from app.repositories import assessments as repo
from app.security.signing import _r2_client, presign_download, r2_configured
from app.services import uploads
from app.services.assessment_marks import attempt_progress


def result_out(result):
    from app.schemas.assessments import McqResultOut
    return McqResultOut(id=result.id, source_id=result.source_id, title_snapshot=result.title_snapshot,
        score_pct=float(result.score_pct) if result.score_pct is not None else None, passed=result.passed,
        attempt_count=result.attempt_count, completed_at=result.completed_at, status=result.status,
        assessment_type=result.assessment_type, feedback=result.feedback)


def audio_out(audio):
    return {"id": str(audio.id), "filename": audio.filename, "scan_status": audio.scan_status,
            "reason": None if audio.scan_status == "clean" else "Audio is awaiting a security check",
            "url": presign_download(audio.r2_key) if audio.scan_status == "clean" else None,
            "available": audio.scan_status == "clean", "mime_type": audio.mime_type,
            "duration_seconds": float(audio.duration_seconds) if audio.duration_seconds is not None else None}


def audio_for(db, set_id, audio_id):
    try:
        row = db.get(AssessmentAudio, uuid.UUID(str(audio_id)))
    except (ValueError, TypeError):
        row = None
    if row is None or row.assessment_set_id != set_id:
        raise NotFound("Assessment audio not found")
    return row


def validate_questions(db, assessment, questions, *, activating=False):
    for question in questions:
        details = question.details or {}
        if assessment.assessment_type == "mcq":
            keys = [option.get("key") for option in question.options or []]
            if len(keys) < 2 or question.correct_option_key not in keys:
                raise DomainError("Each multiple choice question needs options and a correct answer")
        elif assessment.assessment_type == "audio":
            audio = audio_for(db, assessment.id, details.get("audio_id"))
            if activating and audio.scan_status != "clean":
                raise Conflict("Every audio file must pass its security check before activation")
            if details.get("task_mode") == "proofread" and not details.get("starter_text", "").strip():
                raise DomainError("Provide the transcript to proofread")


def question_out(db, assessment, question):
    from app.schemas.assessments import QuestionForWorkerOut
    details = question.details or {}
    return QuestionForWorkerOut(practical_mode=details.get("practical_mode","manual"), id=question.id, prompt=question.prompt, options=question.options or [],
        sort_order=question.sort_order, marks=float(question.marks), question_type=assessment.assessment_type,
        task_mode=details.get("task_mode") if assessment.assessment_type == "audio" else None,
        transcript_type=details.get("transcript_type") if assessment.assessment_type == "audio" else None,
        starter_text=details.get("starter_text", "") if assessment.assessment_type == "audio" and details.get("task_mode") == "proofread" else "",
        audio=audio_out(audio_for(db, assessment.id, details.get("audio_id"))) if assessment.assessment_type == "audio" else None)


def initiate_audio(db, admin, set_id, body):
    assessment = db.get(McqAssessmentSet, set_id)
    if assessment is None:
        raise NotFound("Assessment not found")
    if assessment.is_active or assessment.assessment_type != "audio":
        raise Conflict("Upload audio to an inactive audio assessment")
    if body.kind != "recording" or not body.mime_type.startswith(("audio/", "video/")):
        raise DomainError("Choose an audio or video recording")
    from pathlib import PurePath
    extension = PurePath(body.filename).suffix.lower()
    if extension not in {".mp3", ".wav", ".m4a", ".ogg", ".webm", ".mp4"}:
        raise DomainError("Unsupported recording format")
    if not r2_configured():
        raise Conflict("Private file storage is not configured")
    uploads.require_scanner()
    if body.size_bytes > get_settings().max_upload_bytes:
        raise DomainError("Recording exceeds the upload limit")
    row = AssessmentAudio(assessment_set_id=set_id, filename=body.filename, mime_type=body.mime_type,
                          size_bytes=body.size_bytes, r2_key=f"assessments/{set_id}/quarantine/{uuid.uuid4().hex}{extension}", scan_status="pending")
    db.add(row)
    db.flush()
    settings = get_settings()
    url = _r2_client().generate_presigned_url("put_object", Params={"Bucket": settings.r2_bucket, "Key": row.r2_key,
        "ContentType": row.mime_type, "ContentLength": row.size_bytes}, ExpiresIn=settings.presigned_url_ttl_seconds)
    audit.record(db, actor_id=admin.id, action="assessment.audio_authorized", entity_type="assessment_audio", entity_id=row.id)
    db.commit()
    return {"id": str(row.id), "url": url, "headers": {"Content-Type": row.mime_type}}


def complete_audio(db, admin, set_id, audio_id):
    row = audio_for(db, set_id, audio_id)
    assessment = db.get(McqAssessmentSet, set_id)
    if assessment.is_active:
        raise Conflict("Deactivate the assessment before changing its audio")
    if row.scan_status == "clean":
        return audio_out(row)
    checksum, duration, clean, etag = uploads.verify_object(row)
    if clean:
        final = row.r2_key.replace("/quarantine/", "/approved/")
        _r2_client().copy_object(Bucket=get_settings().r2_bucket, Key=final,
            CopySource={"Bucket": get_settings().r2_bucket, "Key": row.r2_key}, CopySourceIfMatch=etag)
        row.r2_key = final
    row.scan_status, row.checksum, row.duration_seconds = "clean" if clean else "infected", checksum, duration
    audit.record(db, actor_id=admin.id, action="assessment.audio_checked", entity_type="assessment_audio", entity_id=row.id,
                 meta={"clean": clean})
    db.commit()
    return audio_out(row)


def submit(db, worker, assessment, questions, answers, *, commit=True):
    db.scalar(select(User).where(User.id == worker.id).with_for_update())
    previous = repo.result_for(db, worker.id, assessment.id)
    if commit and previous and previous.status == "pending_review":
        raise Conflict("Your previous submission is waiting for marking")
    progress = attempt_progress(assessment.allow_retakes, assessment.max_attempts, previous.attempt_count if previous else 0)
    if commit and not progress["can_attempt"]:
        raise Conflict(progress["blocked_reason"])
    if set(answers) != {str(question.id) for question in questions}:
        raise DomainError("Answer every question before submitting")
    if any(not text.strip() or len(text) > 100000 for text in answers.values()):
        raise DomainError("Answers must contain between 1 and 100,000 characters")
    result = McqResult(worker_id=worker.id, assessment_set_id=assessment.id, source_id=assessment.id,
        title_snapshot=assessment.title, assessment_type=assessment.assessment_type,
        passing_score_snapshot=assessment.passing_score_pct, category_snapshot=assessment.category,
        score_pct=None, passed=None, status="pending_review", attempt_count=(previous.attempt_count + 1 if previous else 1),
        completed_at=datetime.now(UTC))
    db.add(result)
    db.flush()
    for question in questions:
        db.add(McqResultAnswer(mcq_result_id=result.id, question_id=question.id, selected_option_key="-", is_correct=False,
            prompt_snapshot=question.prompt, options_snapshot=[], marks_snapshot=question.marks,
            answer_text=answers[str(question.id)], details_snapshot={**(question.details or {}), "sort_order": question.sort_order}))
    audit.record(db, actor_id=worker.id, action="assessment.submitted_for_marking", entity_type="assessment_result", entity_id=result.id)
    if commit: db.commit()
    else: db.flush()
    return result_out(result)


def submission_detail(db, result_id):
    result = db.get(McqResult, result_id)
    if result is None:
        raise NotFound("Assessment submission not found")
    worker = db.get(User, result.worker_id)
    questions = []
    for answer in sorted(result.answers, key=lambda item: (item.details_snapshot or {}).get("sort_order", 0)):
        details = answer.details_snapshot or {}
        audio = db.get(AssessmentAudio, uuid.UUID(details["audio_id"])) if details.get("audio_id") else None
        questions.append({"id": str(answer.id), "prompt": answer.prompt_snapshot, "answer": answer.answer_text or answer.selected_option_key,
            "marks": float(answer.marks_snapshot or 0), "earned_marks": float(answer.earned_marks) if answer.earned_marks is not None else None,
            "details": details, "audio": audio_out(audio) if audio else None})
    return {"result": result_out(result).model_dump(mode="json"), "worker": worker.full_name, "questions": questions}


def grade(db, admin, result_id, body):
    result = db.scalar(select(McqResult).where(McqResult.id == result_id).with_for_update())
    if result is None or result.assessment_type == "mcq":
        raise NotFound("Written or audio submission not found")
    if result.status != "pending_review":
        raise Conflict("This submission has already been marked")
    if set(body.marks) != {str(answer.id) for answer in result.answers}:
        raise DomainError("Mark every submitted answer")
    total = Decimal(0)
    for answer in result.answers:
        earned = body.marks[str(answer.id)]
        if not earned.is_finite() or earned < 0 or earned > answer.marks_snapshot:
            raise DomainError("Marks must be between zero and the question's maximum")
        answer.earned_marks = earned.quantize(Decimal("0.01"))
        total += answer.earned_marks
    required = {"accuracy", "formatting", "speaker_identification", "timing", "verification"}
    if body.rubric and (set(body.rubric) != required or any(not n.is_finite() or not 0 <= n <= 100 for n in body.rubric.values())):
        raise DomainError("Score all five rubric dimensions between zero and 100")
    critical = list(body.critical_findings)
    critical.extend("Critical question failed: " + (answer.prompt_snapshot or "") for answer in result.answers if (answer.details_snapshot or {}).get("critical") and answer.earned_marks < answer.marks_snapshot)
    result.grading_snapshot = {"rubric_version": body.rubric_version, "rubric": {k:str(v) for k,v in body.rubric.items()}, "critical_findings": critical}
    result.score_pct = total
    result.passed = total >= result.passing_score_snapshot and not critical
    result.status, result.graded_by, result.graded_at, result.feedback = "graded", admin.id, datetime.now(UTC), body.feedback
    if result.passed:
        profile = db.get(WorkerProfile, result.worker_id)
        if profile and result.category_snapshot == "onboarding":
            profile.onboarding_test_passed_at = result.graded_at
        if profile and result.category_snapshot == "preshift":
            profile.last_assessment_passed_at = result.completed_at
    audit.record(db, actor_id=admin.id, action="assessment.graded", entity_type="assessment_result", entity_id=result.id,
                 meta={"score": float(total), "passed": result.passed})
    db.commit()
    return result_out(result)
