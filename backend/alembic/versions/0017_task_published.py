"""Admins publish or unpublish each task; existing tasks stay published."""

import sqlalchemy as sa

from alembic import op

revision = "0017"
down_revision = "0016"
branch_labels = depends_on = None


def upgrade():
    op.add_column("assignments", sa.Column("published", sa.Boolean(), nullable=False, server_default=sa.true()))


def downgrade():
    op.drop_column("assignments", "published")
