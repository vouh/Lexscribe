"""Role & permission checks and FastAPI auth dependencies.

Workers get assignment-scoped access: they can only read or change an order through an assignment
that belongs to them (services.assignments.get_scoped_assignment enforces the scope).
"""

import secrets
from typing import Annotated

from fastapi import Depends, HTTPException, Request, status
from sqlalchemy.orm import Session

from app.core.errors import Forbidden
from app.models import User
from app.models.enums import ADMIN_ROLES, WORKER_ROLES, UserRole, UserStatus
from app.repositories import users as users_repo
from app.repositories.session import get_db
from app.security.auth import TokenClaims, authenticate
from app.security.auth.local import password_mark
from app.services import access

LiveDbSession = Annotated[Session, Depends(get_db)]


def scoped_db(request: Request, db: LiveDbSession):
    from app.services.site_month import configure

    configure(db, request)
    try:
        yield db
    finally:
        db.info.pop("site_month", None)
        db.info.pop("monthly_tables", None)
        db.info.pop("identity_list", None)


DbSession = Annotated[Session, Depends(scoped_db)]


def token_claims(request: Request) -> TokenClaims:
    return authenticate(request)


# Claims come first so an unauthenticated request is rejected before a database session is opened.
def signed_in_user(claims: Annotated[TokenClaims, Depends(token_claims)], db: LiveDbSession) -> User:
    """Whoever is signed in, even before they replace a temporary password. Only for the session and that change."""
    user = users_repo.by_auth_subject(db, claims.subject)
    if user is None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "No LexScribe account for this sign-in")
    if claims.password_mark is not None and not secrets.compare_digest(claims.password_mark, password_mark(user)):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "The password was changed. Sign in again.")
    if user.status != UserStatus.ACTIVE:
        raise HTTPException(status.HTTP_403_FORBIDDEN, f"Account is {user.status}")
    return user


def current_user(user: Annotated[User, Depends(signed_in_user)]) -> User:
    if user.must_change_password:
        raise Forbidden("Choose your own password before you continue", code="PASSWORD_CHANGE_REQUIRED")
    return user


def current_worker(user: Annotated[User, Depends(current_user)]) -> User:
    # Super admins may open the worker dashboard and see all tasks (oversight / testing).
    if user.role not in WORKER_ROLES and user.role != UserRole.SUPER_ADMIN and not (user.role == UserRole.ADMIN and user.worker_profile is not None):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Expert access only")
    # MFA is mandatory for workers and admins (Tech Stack §1).
    if not user.mfa_enabled:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Enable multi-factor authentication to continue")
    return user


def current_admin(user: Annotated[User, Depends(current_user)]) -> User:
    if user.role not in ADMIN_ROLES:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Admin access only")
    if not user.mfa_enabled:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Enable multi-factor authentication to continue")
    return user


def current_super_admin(user: Annotated[User, Depends(current_admin)]) -> User:
    """Managing admins, roles and platform settings."""
    if user.role != UserRole.SUPER_ADMIN:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Super admin access only")
    return user


def require_permission(*permissions: str):
    """For a route's `dependencies`: an admin whose role grants at least one of these. Super admins always pass."""

    def check(user: Annotated[User, Depends(current_admin)], db: LiveDbSession) -> None:
        if not access.can(db, user, *permissions):
            raise HTTPException(status.HTTP_403_FORBIDDEN, "Your role does not allow this. Ask a super admin for access.")

    check.permissions = permissions
    return Depends(check)


def _super_admin_or_read_only(user: Annotated[User, Depends(current_admin)], db: DbSession) -> None:
    if user.role != UserRole.SUPER_ADMIN and not access.is_read_only(db, user):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Super admin access only")


super_admin_or_read_only = Depends(_super_admin_or_read_only)

CurrentWorker = Annotated[User, Depends(current_worker)]
CurrentAdmin = Annotated[User, Depends(current_admin)]
CurrentSuperAdmin = Annotated[User, Depends(current_super_admin)]
CurrentUser = Annotated[User, Depends(current_user)]
SignedInUser = Annotated[User, Depends(signed_in_user)]
