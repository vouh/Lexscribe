"""open marketplace tasks and admin-approved worker claims

Revision ID: 0008
Revises: 0007
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "0008"
down_revision: str | None = "0007"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.alter_column("assignments", "worker_id", existing_type=sa.Uuid(), nullable=True)
    op.add_column("assignments", sa.Column("estimated_pay", sa.Numeric(12, 2), nullable=False, server_default="0"))
    op.add_column("assignments", sa.Column("pay_currency", sa.String(length=3), nullable=False, server_default="USD"))


def downgrade() -> None:
    op.drop_column("assignments", "pay_currency")
    op.drop_column("assignments", "estimated_pay")
    op.alter_column("assignments", "worker_id", existing_type=sa.Uuid(), nullable=False)
