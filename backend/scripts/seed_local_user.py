"""Create or update a local development user for email/password sign-in.

Usage (from backend/, with venv + PSYCOPG_IMPL as in scripts/dev.ps1):
  python scripts/seed_local_user.py
  python scripts/seed_local_user.py --email you@example.com --password 'YourPass1!' --username Kibiru --role admin
"""

from __future__ import annotations

import argparse
import sys
import uuid
from pathlib import Path

# Allow `python scripts/seed_local_user.py` from backend/
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.models import User  # noqa: E402
from app.models.enums import UserRole, UserStatus  # noqa: E402
from app.repositories import users as users_repo  # noqa: E402
from app.repositories.session import get_sessionmaker  # noqa: E402
from app.security.auth.passwords import hash_password  # noqa: E402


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
                mfa_enabled=False,
                status=UserStatus.ACTIVE,
                password_hash=hash_password(args.password),
            )
            db.add(user)
            db.commit()
            print(f"Created {role.value} user {email} (@{username})")
        else:
            user.password_hash = hash_password(args.password)
            user.status = UserStatus.ACTIVE
            user.role = role
            user.full_name = args.name or user.full_name
            user.username = username
            db.commit()
            print(f"Updated {role.value} user {email} (@{username})")
        print("Sign in at /login with that email and the password you passed (default LexScribe1!).")
        print(f'Greeting will show: "Good morning {username}"')


if __name__ == "__main__":
    main()
