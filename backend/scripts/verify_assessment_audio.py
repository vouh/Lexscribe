"""Exercise a complete audio assessment with local private storage and ClamAV.

All accounts, questions, submissions and grades use an isolated in-memory database.
Only a synthetic silent WAV is uploaded to the local test store.
"""

import io
import wave
from urllib.parse import urlparse


def verify():
    import httpx
    from fastapi.testclient import TestClient

    from app.core.config import get_settings
    from app.models.enums import UserRole
    from tests.conftest import app, get_db, make_worker, token_for
    from tests.conftest import db as db_fixture

    settings = get_settings()
    assert settings.environment == "development" and settings.r2_endpoint_url == "http://127.0.0.1:19000", "Local test storage required"
    content = io.BytesIO()
    with wave.open(content, "wb") as audio:
        audio.setnchannels(1)
        audio.setsampwidth(2)
        audio.setframerate(16000)
        audio.writeframes(b"\0\0" * 16000)
    payload = content.getvalue()
    fixture = db_fixture.__wrapped__()
    db = next(fixture)
    app.dependency_overrides[get_db] = lambda: db
    admin, worker = make_worker(db, role=UserRole.ADMIN), make_worker(db, eligible=False)
    try:
        with TestClient(app) as client:
            def call(user, method, path, body=None, expected=200):
                result = client.request(method, "/api/v1" + path, json=body, headers=token_for(user))
                assert result.status_code == expected, f"Assessment request failed: {method} ({result.status_code})"
                return result.json()

            options = {"title": "Synthetic audio integration check", "assessment_type": "audio", "category": "onboarding"}
            assessment = call(admin, "POST", "/admin/assessments", options, expected=201)
            sid = assessment["id"]
            signed = call(admin, "POST", f"/admin/assessment-practical/{sid}/audio", {
                "filename": "synthetic-silence.wav", "mime_type": "audio/wav", "size_bytes": len(payload), "kind": "recording"})
            assert urlparse(signed["url"]).hostname == "127.0.0.1", "Unexpected upload destination"
            assert httpx.put(signed["url"], headers=signed["headers"], content=payload, timeout=30).is_success, "Upload failed"
            checked = call(admin, "POST", f"/admin/assessment-practical/{sid}/audio/{signed['id']}/complete")
            assert checked["scan_status"] == "clean" and checked["duration_seconds"] > 0, "Scan or duration check failed"
            call(admin, "PUT", f"/admin/assessments/{sid}/builder", {**options, "is_active": True, "questions": [{
                "prompt": "Transcribe the synthetic silence", "marks": 100,
                "details": {"audio_id": signed["id"], "task_mode": "transcribe", "transcript_type": "plain_verbatim", "reference_answer": "[Silence]"}}]})
            question = call(worker, "GET", f"/worker/assessments/{sid}/take")[0]
            assert "reference_answer" not in question and "details" not in question, "Marking guide exposed"
            assert httpx.get(question["audio"]["url"], timeout=30).content == payload, "Private playback differs from upload"
            result = call(worker, "POST", f"/worker/assessments/{sid}/submit", {"answers": {question["id"]: "[Silence]"}}, expected=201)
            assert result["status"] == "pending_review" and result["score_pct"] is None, "Submission was not held for marking"
            detail = call(admin, "GET", f"/admin/assessment-practical/results/{result['id']}")
            grade = call(admin, "POST", f"/admin/assessment-practical/results/{result['id']}/grade", {
                "marks": {detail["questions"][0]["id"]: 100}, "feedback": "Synthetic integration check"})
            assert grade["passed"] and grade["score_pct"] == 100, "Manual marking failed"
            print("Passed: private upload, real virus scan, duration verification, worker playback, saved answer and admin marking.")
    finally:
        app.dependency_overrides.clear()
        fixture.close()


if __name__ == "__main__":
    verify()
