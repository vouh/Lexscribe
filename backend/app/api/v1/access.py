"""Staff roles and permissions. Super admins change them; Read Only staff can look."""

import uuid

from fastapi import APIRouter

from app.schemas.access import AssignIn, RoleIn, RolePatch
from app.security.rbac import CurrentSuperAdmin, DbSession, super_admin_or_read_only
from app.services import roles

router = APIRouter(prefix="/admin/access", tags=["admin-access"])


@router.get("/permissions", dependencies=[super_admin_or_read_only])
def list_permissions(db: DbSession) -> list[dict]:
    return roles.permissions(db)


@router.get("/roles", dependencies=[super_admin_or_read_only])
def list_roles(db: DbSession) -> list[dict]:
    return roles.list_roles(db)


@router.post("/roles", status_code=201)
def create_role(body: RoleIn, admin: CurrentSuperAdmin, db: DbSession) -> dict:
    return roles.create(db, admin, body)


@router.patch("/roles/{role_id}")
def update_role(role_id: uuid.UUID, body: RolePatch, admin: CurrentSuperAdmin, db: DbSession) -> dict:
    return roles.update(db, admin, role_id, body)


@router.delete("/roles/{role_id}", status_code=204)
def delete_role(role_id: uuid.UUID, admin: CurrentSuperAdmin, db: DbSession) -> None:
    roles.remove(db, admin, role_id)


@router.get("/staff", dependencies=[super_admin_or_read_only])
def list_staff(db: DbSession) -> list[dict]:
    return roles.staff(db)


@router.put("/staff/{user_id}")
def assign_role(user_id: uuid.UUID, body: AssignIn, admin: CurrentSuperAdmin, db: DbSession) -> dict:
    return roles.assign(db, admin, user_id, body)
