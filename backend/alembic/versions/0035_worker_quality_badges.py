"""Optional admin-assigned quality category; review scores remain calculated."""

import sqlalchemy as sa

from alembic import op

revision = "0035"
down_revision = "0034"
branch_labels = depends_on = None


def upgrade():
    op.add_column("worker_profiles", sa.Column("quality_tier_override", sa.String(16), nullable=True))
    op.create_check_constraint("ck_worker_quality_tier", "worker_profiles", "quality_tier_override IS NULL OR quality_tier_override IN ('provisional', 'C', 'B', 'A', 'S')")


def downgrade():
    op.drop_constraint("ck_worker_quality_tier", "worker_profiles", type_="check")
    op.drop_column("worker_profiles", "quality_tier_override")
