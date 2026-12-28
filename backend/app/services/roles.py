"""Create, edit and assign staff access roles. Only super admins change them."""

import logging
import uuid

from sqlalchemy import delete, func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app import audit
from app.core.errors import Conflict, DomainError, Forbidden, NotFound
from app.models import AccessRole, AccessRolePermission, Permission, User
from app.models.enums import WORKER_ROLES, UserRole, UserStatus
from app.schemas.access import AssignIn, RoleIn, RolePatch
from app.services import access

log = logging.getLogger(__name__)
READ_ONLY = "Read Only"
RESERVED = {"super admin", READ_ONLY.lower()}


def sync(db: Session) -> None:
    """Bring the permissions table in line with the catalogue. Runs when the API starts.

    A role that held every permission also gets new ones, so an update never takes a page away from full admins.
    """
    saved = {row.id: row for row in db.scalars(select(Permission))}
    new = [item for item in access.CATALOG if item[0] not in saved]
    held = {role_id: set(db.scalars(select(AccessRolePermission.permission_id).where(AccessRolePermission.role_id == role_id)))
            for role_id in db.scalars(select(AccessRole.id))} if new and saved else {}  # fmt: skip
    for order, (key, category, label) in enumerate(access.CATALOG):
        row = saved.get(key)
        if row is None:
            db.add(Permission(id=key, category=category, label=label, sort_order=order))
        else:
            row.category, row.label, row.sort_order = category, label, order
    db.flush()
    for role_id, permissions in held.items():
        if set(saved) <= permissions:
            db.add_all(AccessRolePermission(role_id=role_id, permission_id=item[0]) for item in new)
    if db.scalar(select(AccessRole.id).where(AccessRole.is_read_only)) is None:
        db.add(AccessRole(name=READ_ONLY, is_read_only=True))
    try:
        db.commit()
    except IntegrityError:  # Another API process started at the same moment and did it first.
        db.rollback()


def permissions(db: Session) -> list[dict]:
    rows = db.scalars(select(Permission).where(Permission.id.in_(access.KNOWN)).order_by(Permission.sort_order))
    return [{"id": p.id, "category": p.category, "label": p.label} for p in rows]


def _out(db: Session, role: AccessRole) -> dict:
    held = db.scalars(select(AccessRolePermission.permission_id).where(AccessRolePermission.role_id == role.id))
    members = db.execute(
        select(User.id, User.full_name, User.email).where(User.access_role_id == role.id).order_by(User.full_name)
    )
    return {
        "id": str(role.id),
        "name": role.name,
        "is_read_only": role.is_read_only,
        "base_role_id": str(role.base_role_id) if role.base_role_id else None,
        "permission_ids": sorted(access.VIEWS if role.is_read_only else access.with_views(held)),
        "members": [{"id": str(m.id), "name": m.full_name, "email": m.email} for m in members],
    }


def list_roles(db: Session) -> list[dict]:
    return [_out(db, role) for role in db.scalars(select(AccessRole).order_by(AccessRole.name))]


def _role(db: Session, role_id: uuid.UUID) -> AccessRole:
    role = db.get(AccessRole, role_id)
    if role is None:
        raise NotFound("Role not found")
    return role


def _editable(db: Session, role_id: uuid.UUID) -> AccessRole:
    role = _role(db, role_id)
    if role.is_read_only:
        raise Conflict("The Read Only role is built in and cannot be changed")
    if role.base_role_id:
        raise Conflict("This role belongs to one person. Change it from their access.")
    return role


def _free_name(db: Session, name: str, except_id: uuid.UUID | None = None) -> str:
    name = name.strip()
    if not name:
        raise DomainError("Give the role a name")
    if name.lower() in RESERVED:
        raise Conflict(f"{name} is a built-in role")
    taken = select(AccessRole.id).where(func.lower(AccessRole.name) == name.lower())
    if except_id:
        taken = taken.where(AccessRole.id != except_id)
    if db.scalar(taken):
        raise Conflict("A role with that name already exists")
    return name


def _checked(permission_ids: list[str]) -> set[str]:
    if unknown := set(permission_ids) - access.KNOWN:
        raise DomainError(f"Unknown permission: {', '.join(sorted(unknown))}", code="UNKNOWN_PERMISSION")
    if not permission_ids:
        raise DomainError("Choose at least one permission")
    return access.with_views(permission_ids)


def _store(db: Session, role: AccessRole, permission_ids: set[str]) -> None:
    db.execute(delete(AccessRolePermission).where(AccessRolePermission.role_id == role.id))
    db.add_all(AccessRolePermission(role_id=role.id, permission_id=p) for p in sorted(permission_ids))


def _record(db: Session, actor: User, action: str, entity_id: uuid.UUID, kind: str = "access_role", **meta) -> None:
    audit.record(db, actor_id=actor.id, action=action, entity_type=kind, entity_id=entity_id, meta=meta)


def create(db: Session, actor: User, body: RoleIn) -> dict:
    chosen = _checked(body.permission_ids)
    role = AccessRole(name=_free_name(db, body.name))
    db.add(role)
    db.flush()
    _store(db, role, chosen)
    _record(db, actor, "role.created", role.id, name=role.name, permissions=sorted(chosen))
    db.commit()
    return _out(db, role)


def update(db: Session, actor: User, role_id: uuid.UUID, body: RolePatch) -> dict:
    role = _editable(db, role_id)
    if body.name is not None:
        role.name = _free_name(db, body.name, role.id)
    chosen = None
    if body.permission_ids is not None:
        chosen = _checked(body.permission_ids)
        _store(db, role, chosen)
    _record(db, actor, "role.updated", role.id, name=role.name, **({"permissions": sorted(chosen)} if chosen else {}))
    db.commit()
    return _out(db, role)


def remove(db: Session, actor: User, role_id: uuid.UUID) -> None:
    role = _editable(db, role_id)
    personal = select(AccessRole.id).where(AccessRole.base_role_id == role.id)
    on_it = db.scalar(select(func.count()).select_from(User).where(
        (User.access_role_id == role.id) | User.access_role_id.in_(personal)))  # fmt: skip
    if on_it:
        raise Conflict(f"{on_it} {'person has' if on_it == 1 else 'people have'} this role. Give them another role first.")
    _delete(db, role)
    _record(db, actor, "role.deleted", role.id, name=role.name)
    db.commit()


def _delete(db: Session, role: AccessRole) -> None:
    db.execute(delete(AccessRolePermission).where(AccessRolePermission.role_id == role.id))
    db.delete(role)


def clear(db: Session, user: User) -> None:
    """Take away someone's access role, for example when they stop being staff."""
    previous = db.get(AccessRole, user.access_role_id) if user.access_role_id else None
    user.access_role_id = None
    db.flush()
    if previous is not None and previous.base_role_id:
        _delete(db, previous)
        db.flush()


def _staff_out(db: Session, user: User) -> dict:
    role = db.get(AccessRole, user.access_role_id) if user.access_role_id else None
    return {
        "id": str(user.id),
        "name": user.full_name,
        "email": user.email,
        "account": user.role.value,
        "super_admin": user.role == UserRole.SUPER_ADMIN,
        "role_id": str(role.base_role_id or role.id) if role else None,
        "role_name": role.name if role else None,
        "customised": bool(role and role.base_role_id),
        "permission_ids": sorted(access.permissions_for(db, user)),
    }


def staff(db: Session) -> list[dict]:
    """Everyone who can be given admin access: staff first, then workers. Clients keep to their own dashboard."""
    people = db.scalars(
        select(User)
        .where(User.role.in_({UserRole.ADMIN, UserRole.SUPER_ADMIN} | WORKER_ROLES), User.status == UserStatus.ACTIVE)
        .order_by(User.full_name)
    )
    return sorted((_staff_out(db, u) for u in people), key=lambda row: row["account"] not in ("admin", "super_admin"))


def assign(db: Session, actor: User, user_id: uuid.UUID, body: AssignIn) -> dict:
    """Give someone a role. Ticks that differ from the role are kept as that person's own version of it."""
    user = db.get(User, user_id)
    if user is None:
        raise NotFound("Account not found")
    if user.id == actor.id:
        raise Forbidden("You cannot change your own access", code="SELF_CHANGE")
    if user.role == UserRole.SUPER_ADMIN:
        raise Forbidden("Super admin accounts cannot be changed here", code="SUPER_ADMIN_LOCKED")
    if user.role == UserRole.CLIENT:
        raise Conflict("Client accounts cannot be given admin access. Create a staff account for this person.")
    if user.status != UserStatus.ACTIVE:
        raise Conflict("Only active accounts can be given access")

    role = _role(db, body.role_id) if body.role_id else None
    if role is not None and role.base_role_id:
        raise Conflict("That role belongs to another person")
    chosen = None
    if role is not None and body.permission_ids is not None and not role.is_read_only:
        chosen = _checked(body.permission_ids)
        if chosen == set(_out(db, role)["permission_ids"]):
            chosen = None

    clear(db, user)
    if body.super_admin:
        user.role, user.mfa_enabled = UserRole.SUPER_ADMIN, True
    elif role is not None:
        # A worker keeps their worker profile, so they still have the worker dashboard as well.
        user.role, user.mfa_enabled = UserRole.ADMIN, True
        if chosen is not None:
            own = AccessRole(name=f"{role.name[: 77 - len(user.username)]} · {user.username}", base_role_id=role.id)
            db.add(own)
            db.flush()
            _store(db, own, chosen)
            role = own
        user.access_role_id = role.id
    _record(db, actor, "user.access_changed", user.id, "user",
            role="Super Admin" if body.super_admin else role.name if role else "No role",
            **({"permissions": sorted(chosen)} if chosen else {}))  # fmt: skip
    db.commit()
    return _staff_out(db, user)
