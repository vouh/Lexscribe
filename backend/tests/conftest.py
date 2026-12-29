"""Test fixtures: in-memory SQLite database, a signed-in worker and record factories."""

import os
from datetime import UTC, datetime, timedelta

os.environ.setdefault("JWT_SECRET", "test-secret-at-least-32-bytes-long!!")
os.environ.setdefault("ENVIRONMENT", "development")
# Tests must never reach a real Stripe or email account, whatever keys this machine has.
os.environ["STRIPE_SECRET_KEY"] = os.environ["STRIPE_WEBHOOK_SECRET"] = os.environ["RESEND_API_KEY"] = ""
# Nor depend on how sign-in and payments are set up for local use.
os.environ["LOGIN_MFA_REQUIRED"], os.environ["PAYMENTS_SIMULATED"] = "true", "false"

os.environ["APP_BASE_URL"], os.environ["AUTH_JWKS_URL"] = "http://localhost:3000", ""

import jwt
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.main import app
from app.models import (
    AccessRole,
    AccessRolePermission,
    Assignment,
    Base,
    MediaFile,
    Order,
    Speaker,
    TranscriptSegment,
    User,
    WorkerProfile,
)
from app.models.enums import (
    AssignmentRole,
    AssignmentStatus,
    CaseType,
    ClearanceLevel,
    DeliveryTier,
    MediaKind,
    OrderStatus,
    ScanStatus,
    TranscriptType,
    UserRole,
    UserStatus,
    VerificationStatus,
)
from app.repositories.session import get_db
from app.security.auth import attempts, otp
from app.services import access, roles


@pytest.fixture(autouse=True)
def sign_in_attempts(monkeypatch):
    """Counted in memory and forgotten after each test, never in this machine's Redis."""
    store = otp._MemoryStore()
    monkeypatch.setattr(attempts, "_store", lambda: store)


@pytest.fixture
def db() -> Session:
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(engine)
    factory = sessionmaker(bind=engine, expire_on_commit=False)
    with factory() as session:
        yield session


@pytest.fixture
def client(db: Session) -> TestClient:
    app.dependency_overrides[get_db] = lambda: db
    yield TestClient(app)
    app.dependency_overrides.clear()


def token_for(user: User) -> dict[str, str]:
    t = jwt.encode(
        {"sub": user.auth_provider_id, "exp": datetime.now(UTC) + timedelta(hours=1), "amr": ["mfa"]},
        "test-secret-at-least-32-bytes-long!!",
        algorithm="HS256",
    )
    return {"Authorization": f"Bearer {t}"}


_seq = iter(range(1, 10_000))


def full_access(db: Session) -> AccessRole:
    """The Admin role as the migration creates it: every permission."""
    role = db.scalar(select(AccessRole).where(AccessRole.name == "Admin"))
    if role is None:
        roles.sync(db)
        role = AccessRole(name="Admin")
        db.add(role)
        db.flush()
        db.add_all(AccessRolePermission(role_id=role.id, permission_id=p) for p in access.KNOWN)
        db.flush()
    return role


def make_worker(db: Session, *, role: UserRole = UserRole.TRANSCRIBER, eligible: bool = True, **profile) -> User:
    n = next(_seq)
    user = User(
        role=role,
        email=f"w{n}@example.com",
        full_name=f"Worker {n}",
        username=f"worker{n}",
        auth_provider_id=f"sub-{n}",
        mfa_enabled=True,
        status=UserStatus.ACTIVE,
        access_roles=[full_access(db)] if role == UserRole.ADMIN else [],
    )
    db.add(user)
    db.flush()
    now = datetime.now(UTC)
    defaults = {
        "previously_approved": eligible,
        "skills": ["transcription", "proofreading"],
        "jurisdictions": ["Texas"],
        "transcript_types": ["texas_ufm", "federal", "plain_verbatim"],
        "certifications": [],
        "clearance_level": ClearanceLevel.CONFIDENTIAL,
        "verification_status": VerificationStatus.VERIFIED if eligible else VerificationStatus.PENDING,
        "nda_signed_at": now if eligible else None,
        "onboarding_test_passed_at": now if eligible else None,
        "last_assessment_passed_at": now if eligible else None,
    }
    defaults.update(profile)
    db.add(WorkerProfile(user_id=user.id, **defaults))
    db.commit()
    db.refresh(user)
    return user


def make_order(db: Session, **overrides) -> Order:
    n = next(_seq)
    client_user = User(
        role=UserRole.CLIENT,
        email=f"c{n}@example.com",
        full_name="Client",
        username=f"client{n}",
        auth_provider_id=f"client-{n}",
        status=UserStatus.ACTIVE,
    )
    db.add(client_user)
    db.flush()
    fields = {
        "reference": f"LS-2026-{n:04d}",
        "client_id": client_user.id,
        "transcript_type": TranscriptType.TEXAS_UFM,
        "case_type": CaseType.CIVIL,
        "delivery_tier": DeliveryTier.STANDARD,
        "status": OrderStatus.ASSIGNED,
        "commercial_gate_required": False,
        "required_clearance": ClearanceLevel.STANDARD,
    }
    fields.update(overrides)
    order = Order(**fields)
    db.add(order)
    db.flush()
    db.add(
        MediaFile(
            order_id=order.id,
            r2_key=f"orders/{order.id}/original.mp3",
            kind=MediaKind.ORIGINAL,
            mime_type="audio/mpeg",
            size_bytes=1000,
            duration_seconds=600,
            checksum="abc",
            scan_status=ScanStatus.CLEAN,
        )
    )
    db.commit()
    return order


def make_assignment(
    db: Session,
    worker: User,
    order: Order,
    *,
    role: AssignmentRole = AssignmentRole.TRANSCRIBER,
    status: AssignmentStatus = AssignmentStatus.OFFERED,
) -> Assignment:
    a = Assignment(
        order_id=order.id,
        worker_id=worker.id,
        role=role,
        status=status,
        due_at=datetime.now(UTC) + timedelta(days=2),
    )
    db.add(a)
    db.commit()
    return a


def make_segments(db: Session, order: Order, texts: list[tuple[str, float | None]]) -> list[TranscriptSegment]:
    speaker = Speaker(order_id=order.id, label="A", display_name="THE COURT")
    db.add(speaker)
    db.flush()
    segs = [
        TranscriptSegment(
            order_id=order.id,
            segment_index=i,
            start_ms=i * 5000,
            end_ms=i * 5000 + 4000,
            speaker_id=speaker.id,
            text=text,
            confidence=conf,
        )
        for i, (text, conf) in enumerate(texts)
    ]
    db.add_all(segs)
    db.commit()
    return segs


@pytest.fixture(autouse=True)
def outbox(monkeypatch) -> list[dict]:
    """Notification emails that would have been queued. Tests never reach the broker or the provider."""
    from app.services import notify

    sent: list[dict] = []
    monkeypatch.setattr(notify, "dispatch", sent.extend)
    return sent
