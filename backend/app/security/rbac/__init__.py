"""Role & permission checks and FastAPI auth dependencies.

Workers get assignment-scoped access: they can only read or change an order through an assignment
that belongs to them (services.assignments.get_scoped_assignment enforces the scope).
"""

from typing import Annotated

from fastapi import Depends, HTTPException, Request, status
from sqlalchemy.orm import Session

from app.models import User
from app.models.enums import ADMIN_ROLES, WORKER_ROLES, UserRole, UserStatus
from app.repositories import users as users_repo
from app.repositories.session import get_db
from app.security.auth import TokenClaims, authenticate

DbSession = Annotated[Session, Depends(get_db)]


def token_claims(request: Request) -> TokenClaims:
    return authenticate(request)


# Claims come first so an unauthenticated request is rejected before a database session is opened.
def current_user(claims: Annotated[TokenClaims, Depends(token_claims)], db: DbSession) -> User:
    user = users_repo.by_auth_subject(db, claims.subject)
    if user is None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "No LexScribe account for this sign-in")
    if user.status != UserStatus.ACTIVE:
        raise HTTPException(status.HTTP_403_FORBIDDEN, f"Account is {user.status}")
    return user


def current_worker(user: Annotated[User, Depends(current_user)]) -> User:
    # Super admins may open the worker dashboard and see all tasks (oversight / testing).
    if user.role not in WORKER_ROLES and user.role != UserRole.SUPER_ADMIN and not (user.role == UserRole.ADMIN and user.worker_profile is not None):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Worker access only")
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


CurrentWorker = Annotated[User, Depends(current_worker)]
CurrentAdmin = Annotated[User, Depends(current_admin)]
CurrentSuperAdmin = Annotated[User, Depends(current_super_admin)]
CurrentUser = Annotated[User, Depends(current_user)]
