"""A · Identity & Access."""

import uuid
from datetime import datetime

from sqlalchemy import JSON, Boolean, DateTime, ForeignKey, Index, String, Uuid, text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .access import AccessRole
from .base import Base, IdMixin, TimestampMixin, enum_column
from .enums import ClearanceLevel, UserRole, UserStatus, VerificationStatus


class User(IdMixin, TimestampMixin, Base):
    __tablename__ = "users"
    # Kibiru and kibiru are the same username.
    __table_args__ = (Index("uq_users_username_lower", text("lower(username)"), unique=True),)

    role: Mapped[UserRole] = mapped_column(enum_column(UserRole))
    email: Mapped[str] = mapped_column(String(320), unique=True)
    full_name: Mapped[str] = mapped_column(String(200))
    # Compulsory handle for greetings ("Good morning Kibiru"). Not the legal full name.
    username: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    auth_provider_id: Mapped[str] = mapped_column(String(200), unique=True, index=True)
    # Set the first time someone signs in with Google. After that only this Google account works.
    google_id: Mapped[str | None] = mapped_column(String(255), unique=True)
    mfa_enabled: Mapped[bool] = mapped_column(Boolean, default=False)
    status: Mapped[UserStatus] = mapped_column(enum_column(UserStatus), default=UserStatus.PENDING)
    # Empty when an identity provider keeps the passwords.
    password_hash: Mapped[str | None] = mapped_column(String(255))
    # True after admin invite / temporary password — user must set their own before using the app.
    must_change_password: Mapped[bool] = mapped_column(Boolean, default=False)

    # What an admin may do in the admin dashboard. An admin without a role can sign in but opens nothing.
    access_roles: Mapped[list["AccessRole"]] = relationship(secondary="user_access_roles", order_by="AccessRole.name")

    worker_profile: Mapped["WorkerProfile | None"] = relationship(back_populates="user", uselist=False)


class WorkerProfile(TimestampMixin, Base):
    __tablename__ = "worker_profiles"

    user_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("users.id"), primary_key=True)
    previously_approved: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")
    qualification: Mapped[dict] = mapped_column(JSON, default=dict, server_default="{}")
    skills: Mapped[list[str]] = mapped_column(JSON, default=list)
    jurisdictions: Mapped[list[str]] = mapped_column(JSON, default=list)
    transcript_types: Mapped[list[str]] = mapped_column(JSON, default=list)
    # [{"name", "issuer", "evidence_r2_key", "expires_at"}]
    certifications: Mapped[list[dict]] = mapped_column(JSON, default=list)
    csr_eligible: Mapped[bool] = mapped_column(Boolean, default=False)
    csr_number: Mapped[str | None] = mapped_column(String(50))
    clearance_level: Mapped[ClearanceLevel] = mapped_column(
        enum_column(ClearanceLevel), default=ClearanceLevel.STANDARD
    )
    verification_status: Mapped[VerificationStatus] = mapped_column(
        enum_column(VerificationStatus), default=VerificationStatus.PENDING
    )
    # Onboarding gate: formatting test + signed confidentiality agreement (Functional Spec §6)
    nda_signed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    onboarding_test_passed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # 15-minute pre-shift assessment (ops plan §08)
    last_assessment_passed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # Admin-controlled permission to run AI transcription for this worker.
    ai_enabled: Mapped[bool] = mapped_column(Boolean, default=True, server_default="true")
    quality_tier_override: Mapped[str | None] = mapped_column(String(16))

    # Payout identity (ported from WAP worker profile — adapted for LexScribe)
    country: Mapped[str | None] = mapped_column(String(64))
    phone: Mapped[str | None] = mapped_column(String(32))
    residence: Mapped[str | None] = mapped_column(String(200))
    payout_currency: Mapped[str] = mapped_column(String(3), default="USD")
    mobile_money_name: Mapped[str | None] = mapped_column(String(60))
    mobile_money_provider: Mapped[str | None] = mapped_column(String(32))

    user: Mapped[User] = relationship(back_populates="worker_profile")
