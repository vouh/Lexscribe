"""Worker qualification + payout profile. Workers edit claims; pay_tier is admin-assigned."""

from sqlalchemy.orm import Session

from app import audit
from app.core.mobile_money import normalize_mobile_money_name, normalize_mobile_money_provider
from app.models import User, WorkerProfile
from app.models.enums import VerificationStatus
from app.schemas.worker import ProfileOut, ProfileUpdate
from app.services import eligibility, reviews


def _ensure_profile(db: Session, worker: User) -> WorkerProfile:
    if worker.worker_profile is None:
        worker.worker_profile = WorkerProfile(
            user_id=worker.id, skills=[], certifications=[], pay_tier="unassigned", payout_currency="USD"
        )
        db.add(worker.worker_profile)
        db.flush()
    return worker.worker_profile


def get_profile(db: Session, worker: User) -> ProfileOut:
    p = _ensure_profile(db, worker)
    db.commit()
    return ProfileOut(
        full_name=worker.full_name,
        email=worker.email,
        role=worker.role.value,
        skills=p.skills or [],
        certifications=p.certifications or [],
        csr_eligible=p.csr_eligible,
        csr_number=p.csr_number,
        clearance_level=p.clearance_level,
        verification_status=p.verification_status,
        nda_signed=p.nda_signed_at is not None,
        onboarding_test_passed=p.onboarding_test_passed_at is not None,
        last_assessment_passed_at=p.last_assessment_passed_at,
        assessment_current=eligibility.assessment_current(p),
        quality=reviews.quality_for(db, worker),
        country=p.country,
        phone=p.phone,
        residence=p.residence,
        pay_tier=p.pay_tier or "unassigned",
        payout_currency=p.payout_currency or "USD",
        mobile_money_name=p.mobile_money_name,
        mobile_money_provider=p.mobile_money_provider,
    )


def update_profile(db: Session, worker: User, body: ProfileUpdate) -> ProfileOut:
    p = _ensure_profile(db, worker)
    changes: dict = {}
    if body.skills is not None:
        skills = sorted({s.strip().lower() for s in body.skills if s.strip()})
        if skills != sorted(p.skills or []):
            changes["skills"] = skills
            p.skills = skills
    if body.certifications is not None:
        certs = [c.model_dump(mode="json") for c in body.certifications]
        if certs != (p.certifications or []):
            changes["certifications"] = certs
            p.certifications = certs
    if "csr_number" in body.model_fields_set and body.csr_number != p.csr_number:
        changes["csr_number"] = body.csr_number
        p.csr_number = body.csr_number
        p.csr_eligible = False

    # Payout identity fields (do not force re-verification alone, but log)
    payout_fields = ("country", "phone", "residence", "payout_currency")
    for field in payout_fields:
        if field in body.model_fields_set:
            val = getattr(body, field)
            if field == "payout_currency" and val:
                val = val.upper()
            if getattr(p, field) != val:
                changes[field] = val
                setattr(p, field, val)

    if "mobile_money_name" in body.model_fields_set:
        mm = normalize_mobile_money_name(body.mobile_money_name)
        if mm != p.mobile_money_name:
            changes["mobile_money_name"] = mm
            p.mobile_money_name = mm
    if "mobile_money_provider" in body.model_fields_set:
        mp = normalize_mobile_money_provider(body.mobile_money_provider)
        if mp != p.mobile_money_provider:
            changes["mobile_money_provider"] = mp
            p.mobile_money_provider = mp

    if changes:
        # Qualification claim changes go back for verification; payout-only edits do not.
        claim_keys = {"skills", "certifications", "csr_number"}
        if claim_keys & set(changes):
            p.verification_status = VerificationStatus.PENDING
        audit.record(
            db,
            actor_id=worker.id,
            action="worker_profile.updated",
            entity_type="worker_profile",
            entity_id=worker.id,
            meta={"fields": sorted(changes)},
        )
    db.commit()
    return get_profile(db, worker)
