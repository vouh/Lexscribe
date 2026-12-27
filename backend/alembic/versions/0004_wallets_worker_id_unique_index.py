"""align wallets.worker_id unique index with SQLAlchemy model

Revision ID: 0004
Revises: 0003

0003 created a UniqueConstraint plus a non-unique index. The model uses
unique=True, index=True (one unique index). Drop the constraint + old index
and create ix_wallets_worker_id as unique so autogenerate stays clean.
"""

from collections.abc import Sequence

from alembic import op

revision: str = "0004"
down_revision: str | None = "0003"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.drop_constraint("wallets_worker_id_key", "wallets", type_="unique")
    op.drop_index("ix_wallets_worker_id", table_name="wallets")
    op.create_index("ix_wallets_worker_id", "wallets", ["worker_id"], unique=True)


def downgrade() -> None:
    op.drop_index("ix_wallets_worker_id", table_name="wallets")
    op.create_index("ix_wallets_worker_id", "wallets", ["worker_id"], unique=False)
    op.create_unique_constraint("wallets_worker_id_key", "wallets", ["worker_id"])
