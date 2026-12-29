"""Account administration (WAP-style): create + invite, approve pending, change roles.

Admins may create admin/worker/client accounts, assign any of those roles, and share
an invite link so the person sets their own password on first access.
"""

from __future__ import annotations

import uuid

from sqlalchemy import delete, select
from sqlalchemy.orm import Session, object_session

from app import audit
from app.core.errors import Conflict, DomainError, Forbidden, NotFound
from app.models import Assignment, Notification, Order, PayrollRecord, TaskClaim, User, Wallet, WorkerProfile
from app.models.base import Base
from app.models.enums import ADMIN_ROLES, WORKER_ROLES, AssignmentStatus, PayrollStatus, UserRole, UserStatus
from app.models.support import SupportMessageHidden
from app.repositories import users as users_repo
from app.schemas.admin_users import (
    ApproveUserIn,
    ManagedUserCreateOut,
    ManagedUserIn,
    ManagedUserOut,
    ManagedUserPatch,
)
from app.security.auth.invite import deliver_account_invite, generate_placeholder_password, mint_invite_url
from app.security.auth.passwords import hash_password
from app.services import access, intake, roles, stages

# Who may assign which roles. Admins can create other admins and any operational role.
# Only an existing super admin can grant super_admin. Certifiers require independently verified credentials before certification work.
ROLE_CAN_ASSIGN: dict[UserRole, frozenset[UserRole]] = {
    UserRole.SUPER_ADMIN: frozenset(
        {UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.TRANSCRIBER, UserRole.PROOFREADER, UserRole.CERTIFIER, UserRole.CLIENT}
    ),
    UserRole.ADMIN: frozenset(
        {UserRole.ADMIN, UserRole.TRANSCRIBER, UserRole.PROOFREADER, UserRole.CERTIFIER, UserRole.CLIENT}
    ),
}

# The two choices on the public sign-up form. An expert is a worker: they wait as a transcriber until an admin
# approves them and picks the working role.
SELF_REGISTER_ROLES = {"client": UserRole.CLIENT, "expert": UserRole.TRANSCRIBER}


def assignable_roles_for(actor: User) -> frozenset[UserRole]:
    return ROLE_CAN_ASSIGN.get(actor.role, frozenset())


def _assert_can_assign(actor: User, role: UserRole) -> None:
    allowed = assignable_roles_for(actor)
    if role not in allowed:
        raise Forbidden(f"You cannot assign the {role.value} role", code="ROLE_NOT_ASSIGNABLE")


def _role(value: str) -> UserRole:
    try:
        return UserRole(value)
    except ValueError as exc:
        raise DomainError("Invalid role", code="INVALID_ROLE") from exc


def _status(value: str) -> UserStatus:
    try:
        return UserStatus(value)
    except ValueError as exc:
        raise DomainError("Invalid status", code="INVALID_STATUS") from exc


def _normalise_skills(skills: list[str]) -> list[str]:
    return sorted({skill.strip().lower() for skill in skills if skill.strip()})


def _default_skills(role: UserRole) -> list[str]:
    if role == UserRole.TRANSCRIBER:
        return ["transcription"]
    if role == UserRole.PROOFREADER:
        return ["proofreading"]
    return []


def _out(u: User) -> dict:
    return {
        "id": u.id,
        "email": u.email,
        "full_name": u.full_name,
        "username": u.username,
        "role": u.role.value,
        "skills": list(u.worker_profile.skills or []) if u.worker_profile else [],
        "status": u.status.value,
        "mfa_enabled": u.mfa_enabled,
        "ai_enabled": bool(u.worker_profile.ai_enabled) if u.worker_profile else False,
        "must_change_password": bool(u.must_change_password),
        "created_at": u.created_at,
        "has_access": u.role != UserRole.ADMIN or bool(u.access_roles),
        "access_roles": [role.name for role in u.access_roles] if u.role == UserRole.ADMIN else [],
        "permissions": sorted(access.permissions_for(object_session(u), u)),
    }


def list_users(db: Session) -> list[ManagedUserOut]:
    return [ManagedUserOut(**_out(u)) for u in users_repo.all_users(db)]


def create_user(db: Session, actor: User, body: ManagedUserIn) -> ManagedUserCreateOut:
    """Admin-created ACTIVE account. Default: invite link so they set their own password (WAP)."""
    if actor.role not in ADMIN_ROLES:
        raise Forbidden("Only admins can create accounts", code="ADMIN_REQUIRED")
    role = _role(body.role)
    _assert_can_assign(actor, role)
    email = body.email.strip().lower()
    username = body.username.strip()
    if users_repo.by_email(db, email):
        raise Conflict("An account with that email already exists", code="EMAIL_TAKEN")
    if users_repo.by_username(db, username):
        raise Conflict("That username is already taken", code="USERNAME_TAKEN")

    send_invite = body.send_invite
    temp = (body.temporary_password or "").strip()
    if not send_invite and len(temp) < 8:
        raise DomainError(
            "Provide a temporary password (8+ chars), or enable send_invite to share a setup link.",
            code="PASSWORD_OR_INVITE_REQUIRED",
        )

    if send_invite:
        password = generate_placeholder_password()
    else:
        password = temp
    must_change = True  # Always force a personal password on first use (WAP practice)

    user = User(
        id=uuid.uuid4(),
        email=email,
        full_name=body.full_name.strip(),
        username=username,
        role=role,
        auth_provider_id=f"local:{email}",
        mfa_enabled=role != UserRole.CLIENT,
        status=UserStatus.ACTIVE,
        password_hash=hash_password(password),
        must_change_password=must_change,
    )
    db.add(user)
    users_repo.flush_account(db)
    if role in WORKER_ROLES:
        skills = _normalise_skills(body.skills) if body.skills else _default_skills(role)
        db.add(WorkerProfile(user_id=user.id, skills=skills, certifications=[]))
    audit.record(
        db,
        actor_id=actor.id,
        action="user.created",
        entity_type="user",
        entity_id=user.id,
        meta={"role": role.value, "email": email, "send_invite": send_invite, "username": user.username, "account_name": user.full_name},
    )
    db.commit()
    db.refresh(user)

    invite_url: str | None = None
    if send_invite:
        result = deliver_account_invite(
            to_email=email,
            display_name=user.full_name,
            role=role.value,
        )
        invite_url = result.get("invite_url")

    return ManagedUserCreateOut(**_out(user), invite_url=invite_url)


def resend_invite(db: Session, actor: User, user_id: uuid.UUID) -> dict:
    """Mint a fresh set-password link for an account that still must change password."""
    user = _load_mutable(db, actor, user_id)
    if user.status != UserStatus.ACTIVE:
        raise DomainError("Only active accounts can receive invites", code="NOT_ACTIVE")
    url = mint_invite_url(email=user.email)
    if not url:
        raise DomainError("Could not create invite link (Redis unavailable)", code="INVITE_UNAVAILABLE")
    user.must_change_password = True
    audit.record(
        db,
        actor_id=actor.id,
        action="user.invite_resent",
        entity_type="user",
        entity_id=user.id,
        meta={"email": user.email},
    )
    db.commit()
    deliver_account_invite(
        to_email=user.email,
        display_name=user.full_name,
        role=user.role.value,
        setup_url=url,
    )
    return {"ok": True, "invite_url": url, "sent_to": user.email}


def update_user(db: Session, actor: User, user_id: uuid.UUID, body: ManagedUserPatch) -> ManagedUserOut:
    """Change role and/or status on an existing account."""
    user = _load_mutable(db, actor, user_id)
    changes: dict[str, str] = {}
    if body.role is not None:
        role = _role(body.role)
        _assert_can_assign(actor, role)
        if role != user.role:
            changes["role"] = f"{user.role.value} -> {role.value}"
            # Staff start with no access: a super admin picks their role on the Roles page.
            roles.clear(db, user)
            user.role = role
            user.mfa_enabled = role != UserRole.CLIENT
            if role in WORKER_ROLES:
                profile = user.worker_profile
                if profile is None:
                    profile = WorkerProfile(user_id=user.id, skills=_default_skills(role), certifications=[])
                    user.worker_profile = profile
                    db.add(profile)
                elif not profile.skills:
                    profile.skills = _default_skills(role)
    if body.skills is not None:
        if user.role not in WORKER_ROLES:
            raise DomainError("Task roles can only be set for expert accounts", code="NOT_A_WORKER")
        profile = user.worker_profile or WorkerProfile(user_id=user.id, skills=[], certifications=[])
        user.worker_profile = profile
        profile.skills = _normalise_skills(body.skills)
        db.add(profile)
        changes["skills"] = ", ".join(profile.skills) or "none"
    if body.status is not None:
        status = _status(body.status)
        if status in (UserStatus.PENDING, UserStatus.DELETED):
            raise DomainError(f"Cannot set status to {status.value}", code="INVALID_STATUS")
        if status != user.status:
            changes["status"] = f"{user.status.value} -> {status.value}"
            user.status = status

    if body.ai_enabled is not None:
        if user.role not in WORKER_ROLES:
            raise DomainError("AI access can only be set for expert accounts", code="NOT_A_WORKER")
        profile = user.worker_profile or WorkerProfile(user_id=user.id, skills=_default_skills(user.role), certifications=[])
        user.worker_profile = profile
        profile.ai_enabled = body.ai_enabled
        changes["ai_enabled"] = "enabled" if body.ai_enabled else "disabled"

    if changes:
        audit.record(db, actor_id=actor.id, action="user.updated", entity_type="user", entity_id=user.id,
                     meta={**changes, "account_name": user.full_name})
        db.commit()
        db.refresh(user)
    return ManagedUserOut(**_out(user))


def approve_user(db: Session, actor: User, user_id: uuid.UUID, body: ApproveUserIn) -> ManagedUserOut:
    """Approve a pending signup and assign the working role (WAP approve)."""
    user = _load_mutable(db, actor, user_id)
    if user.status != UserStatus.PENDING:
        raise DomainError("Only pending accounts can be approved", code="NOT_PENDING")
    role = _role(body.role) if body.role else user.role
    _assert_can_assign(actor, role)

    user.role = role
    user.status = UserStatus.ACTIVE
    user.mfa_enabled = role != UserRole.CLIENT
    if role in WORKER_ROLES and db.get(WorkerProfile, user.id) is None:
        db.add(WorkerProfile(user_id=user.id, skills=_default_skills(role), certifications=[]))
    audit.record(
        db,
        actor_id=actor.id,
        action="user.approved",
        entity_type="user",
        entity_id=user.id,
        meta={"role": role.value, "username": user.username, "account_name": user.full_name},
    )
    db.commit()
    db.refresh(user)
    return ManagedUserOut(**_out(user))


def reject_user(db: Session, actor: User, user_id: uuid.UUID) -> dict:
    """Reject a pending signup by deleting the account (WAP reject)."""
    user = _load_mutable(db, actor, user_id)
    if user.status != UserStatus.PENDING:
        raise DomainError("Only pending accounts can be rejected", code="NOT_PENDING")
    if not assignable_roles_for(actor):
        raise Forbidden("You cannot reject accounts", code="FORBIDDEN")
    profile = db.get(WorkerProfile, user.id)
    if profile is not None:
        db.delete(profile)
    audit.record(
        db,
        actor_id=actor.id,
        action="user.rejected",
        entity_type="user",
        entity_id=user.id,
        meta={"email": user.email, "username": user.username, "account_name": user.full_name},
    )
    db.delete(user)
    db.commit()
    return {"ok": True, "deleted": True}


def delete_blocker(db: Session, user: User) -> str | None:
    """What has to be finished before this account can go, or None."""
    finished = (AssignmentStatus.COMPLETED, AssignmentStatus.DECLINED)
    if db.scalar(select(Assignment.id).where(Assignment.worker_id == user.id, Assignment.status.not_in(finished)).limit(1)):
        return "they have an unfinished task. Take it back or give it to someone else first"
    if db.scalar(select(TaskClaim.id).where(TaskClaim.worker_id == user.id, TaskClaim.status == "pending").limit(1)):
        return "they asked to take a task. Answer that first"
    owed = db.scalar(select(PayrollRecord.id).where(PayrollRecord.worker_id == user.id, PayrollRecord.status != PayrollStatus.PAID).limit(1))
    if owed or db.scalar(select(Wallet.id).where(Wallet.worker_id == user.id, Wallet.balance != 0).limit(1)):
        return "their pay isn't settled yet"
    for order in db.scalars(select(Order).where(Order.client_id == user.id)):
        if not intake.company_owned(db, order) and stages.current(db, order) != "finalised":
            return f"order {order.reference} isn't finalised"
    return None


# Rows that belong to the account alone and go with it.
_OWN_TABLES = {"user_access_roles", "worker_profiles", "notifications", SupportMessageHidden.__tablename__}


def _has_records(db: Session, user: User) -> bool:
    """Whether orders, work, pay, messages or the audit log still point at this person."""
    for table in Base.metadata.sorted_tables:
        if table.name in _OWN_TABLES:
            continue
        for column in table.columns:
            if any(key.column.table.name == "users" for key in column.foreign_keys) and db.scalar(
                select(column).where(column == user.id).limit(1)
            ):
                return True
    return False


def _remove(db: Session, user: User) -> None:
    roles.clear(db, user)
    db.execute(delete(Notification).where(Notification.user_id == user.id))
    if not _has_records(db, user):
        db.execute(delete(SupportMessageHidden).where(SupportMessageHidden.user_id == user.id))
        if user.worker_profile is not None:
            db.delete(user.worker_profile)
            # Remove the profile first, then reload the relationship as empty.
            # Otherwise deleting a loaded user tries to null the profile's primary key.
            db.flush()
            db.expire(user, ["worker_profile"])
        db.delete(user)
        return
    # Past records keep the name. Signing in and contact details go, and the email and username can be used again.
    user.status = UserStatus.DELETED
    user.email = f"deleted-{user.id.hex}@deleted.invalid"
    user.username = f"deleted-{user.id.hex}"
    user.auth_provider_id = f"deleted:{user.id.hex}"
    user.password_hash = user.google_id = None
    if profile := user.worker_profile:
        profile.phone = profile.residence = profile.mobile_money_name = profile.mobile_money_provider = None


def delete_users(db: Session, actor: User, ids: list[uuid.UUID]) -> dict:
    """Delete accounts for good. All of them go or none do."""
    wanted = sorted(set(ids))
    db.scalars(select(User).where(User.id.in_(wanted)).order_by(User.id).with_for_update()).all()
    users = [_load_mutable(db, actor, user_id) for user_id in wanted]
    kept = [f"@{user.username}: {reason}." for user in users if (reason := delete_blocker(db, user))]
    if kept:
        raise Conflict("Nothing was deleted. " + " ".join(kept), code="ACCOUNT_IN_USE")
    for user in users:
        audit.record(db, actor_id=actor.id, action="user.deleted", entity_type="user", entity_id=user.id,
                     meta={"username": user.username, "name": user.full_name, "role": user.role.value})  # fmt: skip
        _remove(db, user)
        db.flush()
    db.commit()
    return {"deleted": len(users)}


def _load_mutable(db: Session, actor: User, user_id: uuid.UUID) -> User:
    if actor.role not in ADMIN_ROLES:
        raise Forbidden("Only admins can manage accounts", code="ADMIN_REQUIRED")
    user = db.get(User, user_id)
    if user is None or user.status == UserStatus.DELETED:
        raise NotFound("User not found")
    if user.id == actor.id:
        raise Forbidden("You cannot change your own role or status", code="SELF_CHANGE")
    if user.role == UserRole.SUPER_ADMIN:
        raise Forbidden("Super admin accounts cannot be changed here", code="SUPER_ADMIN_LOCKED")
    # Otherwise someone could take over a colleague's account to gain what their own role does not allow.
    if user.role == UserRole.ADMIN and actor.role != UserRole.SUPER_ADMIN:
        raise Forbidden("Only a super admin can change staff accounts", code="STAFF_LOCKED")
    return user
