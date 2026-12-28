"""Staff access: stored permissions, the roles that bundle them, and the roles each person has."""

import uuid

from sqlalchemy import Boolean, ForeignKey, Integer, String, Uuid
from sqlalchemy.orm import Mapped, mapped_column

from .base import Base, IdMixin, TimestampMixin


class Permission(Base):
    __tablename__ = "permissions"

    id: Mapped[str] = mapped_column(String(80), primary_key=True)
    category: Mapped[str] = mapped_column(String(80))
    label: Mapped[str] = mapped_column(String(160))
    sort_order: Mapped[int] = mapped_column(Integer, default=0)


class AccessRole(IdMixin, TimestampMixin, Base):
    __tablename__ = "access_roles"

    name: Mapped[str] = mapped_column(String(80), unique=True)
    # Built in: opens every page and changes nothing.
    is_read_only: Mapped[bool] = mapped_column(Boolean, default=False)
    # One person's own version of another role. It is removed when nobody has it any more.
    base_role_id: Mapped[uuid.UUID | None] = mapped_column(Uuid, ForeignKey("access_roles.id", ondelete="CASCADE"))


class UserAccessRole(Base):
    """Who has which role. One person can have several, and holds everything any of them grants."""

    __tablename__ = "user_access_roles"

    user_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    role_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("access_roles.id", ondelete="CASCADE"), primary_key=True, index=True
    )


class AccessRolePermission(Base):
    __tablename__ = "access_role_permissions"

    role_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("access_roles.id", ondelete="CASCADE"), primary_key=True
    )
    permission_id: Mapped[str] = mapped_column(
        String(80), ForeignKey("permissions.id", ondelete="CASCADE"), primary_key=True
    )
