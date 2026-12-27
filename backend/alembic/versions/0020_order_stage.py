"""Admin-set order stage shown to clients."""

import sqlalchemy as sa

from alembic import op

revision = "0020"
down_revision = "0019"
branch_labels = depends_on = None


def upgrade():
    op.add_column("orders", sa.Column("stage_override", sa.String(20)))
    op.add_column("orders", sa.Column("stage_override_for", sa.String(80)))


def downgrade():
    op.drop_column("orders", "stage_override_for")
    op.drop_column("orders", "stage_override")
