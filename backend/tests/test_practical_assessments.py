"""All three assessment types: private audio, answer snapshots and manual grading."""

from decimal import Decimal
from types import SimpleNamespace

from app.models import AssessmentAudio, McqQuestion, WorkerProfile
from app.models.enums import UserRole
from app.services import assessment_practical as practical
from tests.conftest import make_worker, token_for


def call(client, user, method, path, body=None, status=200):
    response = client.request(method, "/api/v1" + path, json=body, headers=token_for(user))
    assert response.status_code == status, response.text
    return response.json()


def assessment(client, admin, kind, category="training"):
    body = {"title": f"Test {kind}", "assessment_type": kind, "category": category,
            "is_timed": category == "preshift", "time_limit_minutes": 15 if category == "preshift" else None,
            "passing_score_pct": 70, "allow_retakes": True, "max_attempts": 3}
    row = call(client, admin, "POST", "/admin/assessments", body, status=201)
    return row, body


def test_written_answers_wait_for_marking_and_never_expose_reference_answer(client, db):
    admin = make_worker(db, role=UserRole.ADMIN)
    worker = make_worker(db, eligible=False)
    row, settings = assessment(client, admin, "written", "onboarding")
    sid = row["id"]
    question = {"prompt": "Explain the review process", "marks": 100,
                "details": {"reference_answer": "SECRET MARKING GUIDE"}}
    call(client, admin, "PUT", f"/admin/assessments/{sid}/builder", {**settings, "is_active": True, "questions": [question]})
    questions = call(client, worker, "GET", f"/worker/assessments/{sid}/take")
    assert questions[0]["question_type"] == "written"
    assert "SECRET MARKING GUIDE" not in str(questions)
    assert "reference_answer" not in str(questions)
    result = call(client, worker, "POST", f"/worker/assessments/{sid}/submit",
                  {"answers": {questions[0]["id"]: "My complete written explanation."}}, status=201)
    assert result["status"] == "pending_review" and result["score_pct"] is None and result["passed"] is None
    assert db.get(WorkerProfile, worker.id).onboarding_test_passed_at is None
    call(client, worker, "POST", f"/worker/assessments/{sid}/submit", {"answers": {questions[0]["id"]: "Repeat"}}, status=409)
    available = call(client, worker, "GET", "/worker/assessments/available")[0]
    assert available["pending_review"] and not available["can_attempt"]
    call(client, worker, "GET", f"/admin/assessment-practical/results/{result['id']}", status=403)
    detail = call(client, admin, "GET", f"/admin/assessment-practical/results/{result['id']}")
    answer = detail["questions"][0]
    assert answer["answer"] == "My complete written explanation."
    assert answer["details"]["reference_answer"] == "SECRET MARKING GUIDE"
    call(client, admin, "POST", f"/admin/assessment-practical/results/{result['id']}/grade",
         {"marks": {answer["id"]: 101}}, status=400)
    graded = call(client, admin, "POST", f"/admin/assessment-practical/results/{result['id']}/grade",
                  {"marks": {answer["id"]: 85}, "feedback": "Good review steps"})
    assert graded["passed"] and graded["score_pct"] == 85
    assert db.get(WorkerProfile, worker.id).onboarding_test_passed_at is not None
    assert call(client, worker, "GET", "/worker/assessments/results/mine")[0]["feedback"] == "Good review steps"
    call(client, admin, "POST", f"/admin/assessment-practical/results/{result['id']}/grade",
         {"marks": {answer["id"]: 70}}, status=409)


def test_audio_transcription_and_proofreading_use_private_checked_audio(client, db, monkeypatch):
    admin, worker = make_worker(db, role=UserRole.ADMIN), make_worker(db)
    monkeypatch.setattr(practical, "presign_download", lambda key: "https://private.test/short-lived-recording")
    for mode in ("transcribe", "proofread"):
        row, settings = assessment(client, admin, "audio")
        sid = row["id"]
        audio = AssessmentAudio(assessment_set_id=row["id"], filename="sample.wav", r2_key="private/recording.wav",
                                mime_type="audio/wav", size_bytes=1000, scan_status="pending")
        import uuid
        audio.assessment_set_id = uuid.UUID(sid)
        db.add(audio)
        db.commit()
        details = {"audio_id": str(audio.id), "task_mode": mode, "transcript_type": "texas_ufm",
                   "starter_text": "THE COURT: A deliberate typo." if mode == "proofread" else "",
                   "reference_answer": "PRIVATE EXPECTED TRANSCRIPT"}
        question = {"prompt": "Complete the recording task", "marks": 100, "details": details}
        call(client, admin, "PUT", f"/admin/assessments/{sid}/builder", {**settings, "questions": [question]})
        call(client, admin, "PATCH", f"/admin/assessments/{sid}", {**settings, "is_active": True}, status=409)
        audio.scan_status = "clean"
        db.commit()
        call(client, admin, "PATCH", f"/admin/assessments/{sid}", {**settings, "is_active": True})
        questions = call(client, worker, "GET", f"/worker/assessments/{sid}/take")
        q = questions[0]
        assert q["task_mode"] == mode and q["transcript_type"] == "texas_ufm"
        assert q["audio"]["available"] and q["audio"]["url"].startswith("https://private.test/")
        assert q["starter_text"] == details["starter_text"] and "PRIVATE EXPECTED" not in str(q)
        saved = call(client, worker, "POST", f"/worker/assessments/{sid}/submit",
                     {"answers": {q["id"]: "THE COURT: A corrected transcript."}}, status=201)
        assert saved["status"] == "pending_review"
        call(client, worker, "GET", f"/admin/assessment-practical/{sid}/audio/{audio.id}", status=403)


def test_audio_upload_is_scanned_and_frozen_before_it_can_be_used(client, db, monkeypatch):
    admin, worker = make_worker(db, role=UserRole.ADMIN), make_worker(db)
    row, _ = assessment(client, admin, "audio")
    sid = row["id"]
    copies = []
    storage = SimpleNamespace(generate_presigned_url=lambda *args, **kwargs: "https://storage.test/upload",
                              copy_object=lambda **kwargs: copies.append(kwargs))
    monkeypatch.setattr(practical, "r2_configured", lambda: True)
    monkeypatch.setattr(practical, "_r2_client", lambda: storage)
    monkeypatch.setattr(practical, "presign_download", lambda key: "https://storage.test/read")
    monkeypatch.setattr(practical.uploads, "require_scanner", lambda: None)
    monkeypatch.setattr(practical.uploads, "verify_object", lambda row: ("abc", 12, True, "etag-checked"))
    body = {"filename": "speech.wav", "mime_type": "audio/wav", "size_bytes": 1000, "kind": "recording"}
    call(client, worker, "POST", f"/admin/assessment-practical/{sid}/audio", body, status=403)
    uploaded = call(client, admin, "POST", f"/admin/assessment-practical/{sid}/audio", body)
    checked = call(client, admin, "POST", f"/admin/assessment-practical/{sid}/audio/{uploaded['id']}/complete")
    assert checked["scan_status"] == "clean" and checked["duration_seconds"] == 12
    assert copies[0]["CopySourceIfMatch"] == "etag-checked" and "/approved/" in copies[0]["Key"]
    other, _ = assessment(client, admin, "audio")
    call(client, admin, "GET", f"/admin/assessment-practical/{other['id']}/audio/{uploaded['id']}", status=404)


def test_manual_marks_and_guide_are_snapshotted_before_builder_changes(client, db):
    admin, worker = make_worker(db, role=UserRole.ADMIN), make_worker(db)
    row, settings = assessment(client, admin, "written")
    sid = row["id"]
    call(client, admin, "PUT", f"/admin/assessments/{sid}/builder", {**settings, "is_active": True,
        "questions": [{"prompt": "Original question", "marks": 100, "details": {"reference_answer": "Original guide"}}]})
    q = call(client, worker, "GET", f"/worker/assessments/{sid}/take")[0]
    result = call(client, worker, "POST", f"/worker/assessments/{sid}/submit", {"answers": {q["id"]: "Saved answer"}}, status=201)
    import uuid
    question = db.get(McqQuestion, uuid.UUID(q["id"]))
    question.prompt, question.marks, question.details = "Changed", Decimal(20), {"reference_answer": "Changed guide"}
    db.commit()
    snapshot = call(client, admin, "GET", f"/admin/assessment-practical/results/{result['id']}")["questions"][0]
    assert snapshot["prompt"] == "Original question" and snapshot["marks"] == 100
    assert snapshot["details"]["reference_answer"] == "Original guide"
