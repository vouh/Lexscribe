"""Create or update a local development user for email/password sign-in.

Usage (from backend/, with venv + PSYCOPG_IMPL as in scripts/dev.ps1):
  python scripts/seed_local_user.py
  python scripts/seed_local_user.py --email you@example.com --password 'YourPass1!' --username Kibiru --role admin
"""

from __future__ import annotations

import argparse
import sys
import uuid
from datetime import UTC, datetime
from pathlib import Path

# Allow `python scripts/seed_local_user.py` from backend/
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from sqlalchemy import select  # noqa: E402

from app.models import AccessRole, User, WorkerProfile  # noqa: E402
from app.models.enums import ClearanceLevel, UserRole, UserStatus, VerificationStatus  # noqa: E402
from app.repositories import users as users_repo  # noqa: E402
from app.repositories.session import get_sessionmaker  # noqa: E402
from app.security.auth.passwords import hash_password  # noqa: E402

# Dual-role skills so the seeded account can transcribe and proofread locally.
_WORKER_SKILLS = ["transcription", "proofreading"]


def _ensure_worker_profile(db, user: User) -> None:
    """Attach a verified dual-skill worker profile for dashboard + self-QA testing."""
    now = datetime.now(UTC)
    profile = user.worker_profile
    if profile is None:
        db.add(
            WorkerProfile(
                user_id=user.id,
                skills=list(_WORKER_SKILLS),
                certifications=[],
                clearance_level=ClearanceLevel.CONFIDENTIAL,
                verification_status=VerificationStatus.VERIFIED,
                nda_signed_at=now,
                onboarding_test_passed_at=now,
                last_assessment_passed_at=now,
            )
        )
        return
    skills = {str(s).lower() for s in (profile.skills or [])}
    skills.update(_WORKER_SKILLS)
    profile.skills = sorted(skills)
    profile.clearance_level = ClearanceLevel.CONFIDENTIAL
    profile.verification_status = VerificationStatus.VERIFIED
    profile.nda_signed_at = profile.nda_signed_at or now
    profile.onboarding_test_passed_at = profile.onboarding_test_passed_at or now
    profile.last_assessment_passed_at = profile.last_assessment_passed_at or now


def _give_full_access(db, user) -> None:
    """A local admin gets the Admin role the migrations create, so every page opens."""
    if user.role == UserRole.ADMIN and user.access_role_id is None:
        user.access_role_id = db.scalar(select(AccessRole.id).where(AccessRole.name == "Admin"))


def main() -> None:
    p = argparse.ArgumentParser(description="Seed a local LexScribe user")
    p.add_argument("--email", default="peterkelvinkibiru1532@gmail.com")
    p.add_argument("--password", default="LexScribe1!")
    p.add_argument("--name", default="Kelvin Kibiru")
    p.add_argument("--username", default="", help="Compulsory greeting handle (default: second name)")
    p.add_argument(
        "--role",
        default="super_admin",
        choices=[r.value for r in UserRole],
    )
    args = p.parse_args()

    email = args.email.strip().lower()
    role = UserRole(args.role)
    parts = args.name.strip().split()
    username = args.username.strip() or (parts[1] if len(parts) >= 2 else parts[0] if parts else "user")

    with get_sessionmaker()() as db:
        user = users_repo.by_email(db, email)
        if user is None:
            user = User(
                id=uuid.uuid4(),
                email=email,
                full_name=args.name,
                username=username,
                role=role,
                auth_provider_id=f"local:{email}",
                # Same rule as services.users: staff roles are MFA-enrolled, or admin/worker APIs refuse them.
                mfa_enabled=role != UserRole.CLIENT,
                status=UserStatus.ACTIVE,
                password_hash=hash_password(args.password),
            )
            db.add(user)
            db.flush()
            _ensure_worker_profile(db, user)
            _give_full_access(db, user)
            db.commit()
            print(f"Created {role.value} user {email} (@{username})")
        else:
            user.password_hash = hash_password(args.password)
            user.status = UserStatus.ACTIVE
            user.role = role
            user.mfa_enabled = role != UserRole.CLIENT
            user.full_name = args.name or user.full_name
            user.username = username
            _ensure_worker_profile(db, user)
            _give_full_access(db, user)
            db.commit()
            print(f"Updated {role.value} user {email} (@{username})")
        print("Sign in at /login with that email and the password you passed (default LexScribe1!).")
        print(f'Greeting will show: "Good morning {username}"')
        print("Worker profile skills: transcription + proofreading (dual-role for local QA).")


if __name__ == "__main__":
    main()
