"""Add two synthetic local workers without resetting existing users or real assessment history."""

import argparse
import json
import secrets
import sys
import uuid
from datetime import UTC, datetime
from pathlib import Path


def main():
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
    from sqlalchemy import select
    from sqlalchemy.engine import make_url

    from app import audit
    from app.core.config import get_settings
    from app.models import User, WorkerProfile
    from app.models.enums import ADMIN_ROLES, ClearanceLevel, UserRole, UserStatus, VerificationStatus
    from app.repositories.session import get_sessionmaker
    from app.security.auth.passwords import hash_password

    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--apply", action="store_true")
    parser.add_argument("--actor-id", type=uuid.UUID)
    args = parser.parse_args()
    settings = get_settings()
    if settings.environment != "development" or make_url(settings.database_url).host not in {"localhost", "127.0.0.1", "::1"}:
        parser.error("Synthetic workers may only be seeded into the local development database")
    credentials_file = Path(__file__).resolve().parents[2] / "backups" / "demo-worker-logins.json"
    credentials = json.loads(credentials_file.read_text()) if credentials_file.exists() else {}
    namespace = uuid.UUID("7e9f0d28-7638-4863-9803-2076d699dca4")
    report = []
    with get_sessionmaker()() as db:
        actor = db.get(User, args.actor_id) if args.actor_id else None
        if args.apply and (actor is None or actor.role not in ADMIN_ROLES or actor.status != UserStatus.ACTIVE):
            parser.error("An active administrator --actor-id is required")
        now = datetime.now(UTC)
        for index in (1, 2):
            email = f"demo.worker{index}@lexscribe.test"
            user_id = uuid.uuid5(namespace, email)
            user = db.scalar(select(User).where(User.email == email))
            if user is not None and user.id != user_id:
                parser.error("A reserved demo email is already in use; existing account left unchanged")
            report.append({"name": f"Demo Worker {index}", "email": email, "action": "preserved" if user else "created" if args.apply else "would create"})
            if user is not None or not args.apply:
                continue
            password = secrets.token_urlsafe(24)
            user = User(id=user_id, email=email, full_name=f"Demo Worker {index}", username=f"demo_worker_{index}",
                        role=UserRole.TRANSCRIBER, status=UserStatus.ACTIVE, mfa_enabled=True,
                        auth_provider_id=f"local:{email}", password_hash=hash_password(password), must_change_password=True)
            db.add(user)
            db.flush()
            db.add(WorkerProfile(user_id=user.id, skills=["transcription", "proofreading"], jurisdictions=["Texas"],
                                 transcript_types=["texas_ufm", "federal", "plain_verbatim"], certifications=[],
                                 verification_status=VerificationStatus.VERIFIED, clearance_level=ClearanceLevel.CONFIDENTIAL,
                                 nda_signed_at=now, onboarding_test_passed_at=now, last_assessment_passed_at=now,
                                 pay_tier="demo", payout_currency="USD"))
            credentials[email] = {"username": user.username, "temporary_password": password}
            audit.record(db, actor_id=actor.id, action="demo.worker_created", entity_type="user", entity_id=user.id, meta={"synthetic": True})
        if args.apply:
            credentials_file.parent.mkdir(exist_ok=True)
            credentials_file.write_text(json.dumps(credentials, indent=2), encoding="utf-8")
            db.commit()
    print(json.dumps(report, indent=2))
    if args.apply:
        print("Temporary logins are saved in the ignored backups/demo-worker-logins.json file. Existing passwords and profiles were not changed.")


if __name__ == "__main__":
    main()
