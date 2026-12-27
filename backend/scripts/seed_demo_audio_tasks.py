"""Download a public-domain speech sample and seed it as one editable worker task.

Sources (LibriSpeech / DeepSpeech test clips — public-domain book readings):
  https://github.com/mozilla/DeepSpeech/tree/master/audio

Usage (from backend/, with venv + DB up):
  .\\.venv\\Scripts\\python.exe scripts\\seed_demo_audio_tasks.py
  .\\.venv\\Scripts\\python.exe scripts\\seed_demo_audio_tasks.py --worker-email you@example.com

Then sign in as that worker → Tasks → Learn more → Open transcript editor.
Playback uses GET /dev/media/... (no R2 required). AI draft is simulated as pending segments
(real AssemblyAI/etc. still needs API keys + R2 — see docs §1.1).
"""

from __future__ import annotations

import argparse
import hashlib
import sys
import urllib.request
import uuid
import wave
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from sqlalchemy import select  # noqa: E402

from app.models import (  # noqa: E402
    Assignment,
    GlossaryTerm,
    MediaFile,
    Order,
    Speaker,
    TranscriptSegment,
    User,
    WorkerProfile,
)
from app.models.enums import (  # noqa: E402
    AssignmentRole,
    AssignmentStatus,
    CaseType,
    ClearanceLevel,
    DeliveryTier,
    MediaKind,
    OrderStatus,
    ScanStatus,
    SegmentReviewStatus,
    TranscriptType,
    UserRole,
    UserStatus,
    VerificationStatus,
    VerbatimMode,
)
from app.repositories import users as users_repo  # noqa: E402
from app.repositories.session import get_sessionmaker  # noqa: E402
from app.security.auth.passwords import hash_password  # noqa: E402
from app.security.signing import LOCAL_MEDIA_PREFIX  # noqa: E402

AUDIO_DIR = Path(__file__).resolve().parents[1] / "fixtures" / "audio"

# Short LibriSpeech ASR fixtures (CC BY 4.0 book readings).
_BASE = "https://raw.githubusercontent.com/njetty/audio.cpp/8a985333f86748d18f4e839153bd72c219af1cc7/assets/asr_validation/librispeech"
SAMPLES = [
    {
        "file": "demo_librispeech_6930_0001.wav",
        "url": f"{_BASE}/librispeech_test_clean_6930-75918-0001.wav",
        "reference": "LS-DEMO-0001",
        "matter": "Demo — Alvarez v. Brightwater Holdings",
        "case_type": CaseType.CIVIL,
        "transcript_type": TranscriptType.TEXAS_UFM,
        "pay": Decimal("45.00"),
        "glossary": [
            ("Alvarez", "Plaintiff", "name"),
            ("Brightwater Holdings", "Defendant company", "name"),
        ],
        "draft": [
            (0, 7600, "A", "The English forwarded to the French baskets of flowers, of which they had made a plentiful provision to greet the arrival of the young princess."),
            (7600, 14200, "A", "The French in return invited the English to a supper which was to be given the next day."),
        ],
    },
]


def _download(url: str, dest: Path) -> None:
    dest.parent.mkdir(parents=True, exist_ok=True)
    if dest.is_file() and dest.stat().st_size > 1000:
        print(f"  already have {dest.name}")
        return
    print(f"  downloading {dest.name} …")
    req = urllib.request.Request(url, headers={"User-Agent": "LexScribe-seed/1.0"})
    with urllib.request.urlopen(req, timeout=60) as resp, dest.open("wb") as out:
        out.write(resp.read())


def _wav_meta(path: Path) -> tuple[int, int, str]:
    with wave.open(str(path), "rb") as w:
        frames = w.getnframes()
        rate = w.getframerate() or 1
        seconds = max(1, int(round(frames / rate)))
    checksum = hashlib.sha256(path.read_bytes()).hexdigest()
    return seconds, path.stat().st_size, checksum


def _ensure_worker(db, email: str, password: str) -> User:
    user = users_repo.by_email(db, email)
    now = datetime.now(UTC)
    if user is None:
        user = User(
            id=uuid.uuid4(),
            email=email,
            full_name="Demo Transcriber",
            username="demo_worker",
            role=UserRole.TRANSCRIBER,
            auth_provider_id=f"local:{email}",
            mfa_enabled=False,
            status=UserStatus.ACTIVE,
            password_hash=hash_password(password),
        )
        db.add(user)
        db.flush()
        db.add(
            WorkerProfile(
                user_id=user.id,
                skills=["transcription", "proofreading"],
                certifications=[],
                clearance_level=ClearanceLevel.CONFIDENTIAL,
                verification_status=VerificationStatus.VERIFIED,
                nda_signed_at=now,
                onboarding_test_passed_at=now,
                last_assessment_passed_at=now,
            )
        )
        print(f"Created worker {email}")
    else:
        user.role = UserRole.TRANSCRIBER
        user.status = UserStatus.ACTIVE
        user.password_hash = hash_password(password)
        if user.worker_profile is None:
            db.add(
                WorkerProfile(
                    user_id=user.id,
                    skills=["transcription"],
                    certifications=[],
                    clearance_level=ClearanceLevel.CONFIDENTIAL,
                    verification_status=VerificationStatus.VERIFIED,
                    nda_signed_at=now,
                    onboarding_test_passed_at=now,
                    last_assessment_passed_at=now,
                )
            )
        else:
            skills = {str(s).lower() for s in (user.worker_profile.skills or [])}
            skills.update({"transcription", "proofreading"})
            user.worker_profile.skills = sorted(skills)
            user.worker_profile.verification_status = VerificationStatus.VERIFIED
            user.worker_profile.clearance_level = ClearanceLevel.CONFIDENTIAL
            user.worker_profile.nda_signed_at = user.worker_profile.nda_signed_at or now
            user.worker_profile.onboarding_test_passed_at = user.worker_profile.onboarding_test_passed_at or now
            user.worker_profile.last_assessment_passed_at = user.worker_profile.last_assessment_passed_at or now
        print(f"Updated worker {email}")
    db.commit()
    db.refresh(user)
    return user


def _ensure_client(db) -> User:
    email = "demo.client@lexscribe.local"
    user = users_repo.by_email(db, email)
    if user is None:
        user = User(
            id=uuid.uuid4(),
            email=email,
            full_name="Demo Client",
            username="demo_client",
            role=UserRole.CLIENT,
            auth_provider_id=f"local:{email}",
            status=UserStatus.ACTIVE,
            password_hash=hash_password("LexScribe1!"),
        )
        db.add(user)
        db.commit()
        db.refresh(user)
    return user


def _seed_one(db, worker: User, client: User, sample: dict) -> None:
    path = AUDIO_DIR / sample["file"]
    duration, size, checksum = _wav_meta(path)
    ref = sample["reference"]

    existing = db.scalar(select(Order).where(Order.reference == ref))
    if existing:
        a = db.scalar(select(Assignment).where(Assignment.order_id == existing.id))
        if a:
            a.worker_id = worker.id
            a.status = AssignmentStatus.IN_PROGRESS
            a.accepted_at = a.accepted_at or datetime.now(UTC)
            a.estimated_pay = sample["pay"]
            a.pay_currency = "USD"
        media = db.scalar(select(MediaFile).where(MediaFile.order_id == existing.id))
        if media:
            media.r2_key = f"{LOCAL_MEDIA_PREFIX}{sample['file']}"
            media.scan_status = ScanStatus.CLEAN
            media.duration_seconds = duration
            media.size_bytes = size
            media.checksum = checksum
            media.mime_type = "audio/wav"
        db.commit()
        print(f"  refreshed {ref} → assignment {a.id if a else '?'}")
        return

    order = Order(
        id=uuid.uuid4(),
        reference=ref,
        client_id=client.id,
        matter_name=sample["matter"],
        transcript_type=sample["transcript_type"],
        case_type=sample["case_type"],
        certification_required=False,
        delivery_tier=DeliveryTier.STANDARD,
        verbatim_mode=VerbatimMode.TRUE,
        timestamps_required=True,
        redacted_copy_required=False,
        required_clearance=ClearanceLevel.STANDARD,
        ai_authorized=True,
        external_ai_authorized=False,
        status=OrderStatus.DRAFT_IN_PROGRESS,
    )
    db.add(order)
    db.flush()

    db.add(
        MediaFile(
            id=uuid.uuid4(),
            order_id=order.id,
            r2_key=f"{LOCAL_MEDIA_PREFIX}{sample['file']}",
            kind=MediaKind.ORIGINAL,
            mime_type="audio/wav",
            size_bytes=size,
            duration_seconds=duration,
            checksum=checksum,
            scan_status=ScanStatus.CLEAN,
            version=1,
        )
    )

    speakers: dict[str, Speaker] = {}
    for i, (start_ms, end_ms, label, text) in enumerate(sample["draft"]):
        if label not in speakers:
            sp = Speaker(id=uuid.uuid4(), order_id=order.id, label=label, display_name=None)
            db.add(sp)
            db.flush()
            speakers[label] = sp
        db.add(
            TranscriptSegment(
                id=uuid.uuid4(),
                order_id=order.id,
                segment_index=i,
                start_ms=start_ms,
                end_ms=end_ms,
                speaker_id=speakers[label].id,
                text=text,
                confidence=0.72,
                review_status=SegmentReviewStatus.PENDING,
            )
        )

    for term, expansion, category in sample["glossary"]:
        db.add(
            GlossaryTerm(
                id=uuid.uuid4(),
                order_id=order.id,
                term=term,
                expansion=expansion,
                category=category,
            )
        )

    assignment = Assignment(
        id=uuid.uuid4(),
        order_id=order.id,
        worker_id=worker.id,
        role=AssignmentRole.TRANSCRIBER,
        status=AssignmentStatus.IN_PROGRESS,
        due_at=datetime.now(UTC) + timedelta(days=3),
        accepted_at=datetime.now(UTC),
        estimated_pay=sample["pay"],
        pay_currency="USD",
    )
    db.add(assignment)
    db.commit()
    print(f"  created {ref} → task {assignment.id} ({duration}s audio)")


def _seed_invoice_and_transcript(db, order: Order) -> None:
    """An unpaid invoice and a finished file, so every order stage can be tried. Safe to run twice."""
    from app.documents.export import export_docx, export_pdf
    from app.documents.layout import paginate
    from app.models.enums import ADMIN_ROLES
    from app.models.production import DeliveryVersion, Quote

    if not db.scalar(select(Quote.id).where(Quote.order_id == order.id)):
        db.add(
            Quote(
                order_id=order.id,
                amount=Decimal("75.00"),
                currency="USD",
                breakdown={"note": "Demo invoice"},
                expires_at=datetime.now(UTC) + timedelta(days=30),
                payment_status="unpaid",
                payment_plan="full",
            )
        )
    admin = db.scalar(select(User).where(User.role.in_(ADMIN_ROLES)).order_by(User.created_at))
    if admin and not db.scalar(select(DeliveryVersion.id).where(DeliveryVersion.order_id == order.id)):
        segments = list(
            db.scalars(
                select(TranscriptSegment)
                .where(TranscriptSegment.order_id == order.id)
                .order_by(TranscriptSegment.segment_index)
            )
        )
        names = {
            sp.id: sp.display_name or f"Speaker {sp.label}"
            for sp in db.scalars(select(Speaker).where(Speaker.order_id == order.id))
        }
        layout = paginate(order, segments, names)
        db.add(
            DeliveryVersion(
                order_id=order.id,
                version=1,
                source_hash="demo",
                snapshot={
                    "matter_name": order.matter_name,
                    "transcript": [
                        {"start_ms": seg.start_ms, "speaker": names.get(seg.speaker_id), "text": seg.text}
                        for seg in segments
                    ],
                },
                artifacts={},
                pdf=export_pdf(layout, order.reference),
                docx=export_docx(layout, order.reference),
                approved_by=admin.id,
            )
        )
    db.commit()
    print(f"  {order.reference}: demo invoice and transcript ready")


def main() -> None:
    p = argparse.ArgumentParser(description="Seed one demo audio transcription task")
    p.add_argument("--worker-email", default="worker@lexscribe.local")
    p.add_argument("--password", default="LexScribe1!")
    args = p.parse_args()

    print("Downloading public-domain speech samples…")
    for sample in SAMPLES:
        _download(sample["url"], AUDIO_DIR / sample["file"])

    with get_sessionmaker()() as db:
        worker = _ensure_worker(db, args.worker_email.strip().lower(), args.password)
        client = _ensure_client(db)
        print("Seeding orders / media / drafts / glossary / assignments…")
        for sample in SAMPLES:
            _seed_one(db, worker, client, sample)
            _seed_invoice_and_transcript(db, db.scalar(select(Order).where(Order.reference == sample["reference"])))

    print()
    print("Done. Test in the site:")
    print(f"  1. Sign in at /login as {args.worker_email} / {args.password}")
    print("  2. Open Worker → Tasks (one demo job: LS-DEMO-0001)")
    print("  3. Learn more → see Matter glossary → Open transcript editor")
    print("  4. Play audio (served from /dev/media/…), edit pending AI-style segments")
    print()
    print("AI note: segments are a stub draft for editor testing.")
    print("  Real AI (AssemblyAI / GPT-4o / Deepgram / self-hosted) needs keys + R2 —")
    print("  see docs/System_Design.md#docs-lexscribe-technology-stack-and-system-design-v1-0 §1.1")
    print("  and backend/app/ai/ + backend/app/core/adapters/transcription.py")


if __name__ == "__main__":
    main()
