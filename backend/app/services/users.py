"""Account administration (WAP-style): create + invite, approve pending, change roles.

Admins may create admin/worker/client accounts, assign any of those roles, and share
an invite link so the person sets their own password on first access.
"""

from __future__ import annotations

import uuid

from sqlalchemy.orm import Session, object_session

from app import audit
from app.core.errors import Conflict, DomainError, Forbidden, NotFound
from app.models import User, WorkerProfile
from app.models.enums import ADMIN_ROLES, WORKER_ROLES, UserRole, UserStatus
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
from app.services import access, roles

# Who may assign which roles. Admins can create other admins and any operational role.
# Only an existing super admin can grant super_admin. Certifier is retired: old accounts keep it, nobody new gets it.
ROLE_CAN_ASSIGN: dict[UserRole, frozenset[UserRole]] = {
    UserRole.SUPER_ADMIN: frozenset(
        {UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.TRANSCRIBER, UserRole.PROOFREADER, UserRole.CLIENT}
    ),
    UserRole.ADMIN: frozenset(
        {UserRole.ADMIN, UserRole.TRANSCRIBER, UserRole.PROOFREADER, UserRole.CLIENT}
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
        meta={"role": role.value, "email": email, "send_invite": send_invite},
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
            raise DomainError("Task roles can only be set for worker accounts", code="NOT_A_WORKER")
        profile = user.worker_profile or WorkerProfile(user_id=user.id, skills=[], certifications=[])
        user.worker_profile = profile
        profile.skills = _normalise_skills(body.skills)
        db.add(profile)
        changes["skills"] = ", ".join(profile.skills) or "none"
    if body.status is not None:
        status = _status(body.status)
        if status == UserStatus.PENDING:
            raise DomainError("Cannot set status back to pending", code="INVALID_STATUS")
        if status != user.status:
            changes["status"] = f"{user.status.value} -> {status.value}"
            user.status = status

    if body.ai_enabled is not None:
        if user.role not in WORKER_ROLES:
            raise DomainError("AI access can only be set for worker accounts", code="NOT_A_WORKER")
        profile = user.worker_profile or WorkerProfile(user_id=user.id, skills=_default_skills(user.role), certifications=[])
        user.worker_profile = profile
        profile.ai_enabled = body.ai_enabled
        changes["ai_enabled"] = "enabled" if body.ai_enabled else "disabled"

    if changes:
        audit.record(db, actor_id=actor.id, action="user.updated", entity_type="user", entity_id=user.id, meta=changes)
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
        meta={"role": role.value},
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
        meta={"email": user.email},
    )
    db.delete(user)
    db.commit()
    return {"ok": True, "deleted": True}


def _load_mutable(db: Session, actor: User, user_id: uuid.UUID) -> User:
    if actor.role not in ADMIN_ROLES:
        raise Forbidden("Only admins can manage accounts", code="ADMIN_REQUIRED")
    user = db.get(User, user_id)
    if user is None:
        raise NotFound("User not found")
    if user.id == actor.id:
        raise Forbidden("You cannot change your own role or status", code="SELF_CHANGE")
    if user.role == UserRole.SUPER_ADMIN:
        raise Forbidden("Super admin accounts cannot be changed here", code="SUPER_ADMIN_LOCKED")
    # Otherwise someone could take over a colleague's account to gain what their own role does not allow.
    if user.role == UserRole.ADMIN and actor.role != UserRole.SUPER_ADMIN:
        raise Forbidden("Only a super admin can change staff accounts", code="STAFF_LOCKED")
    return user
