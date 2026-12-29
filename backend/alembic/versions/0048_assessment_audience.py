"""Restrict case-based pre-shift assessments to their assigned expert."""
from alembic import op
import sqlalchemy as sa
revision = "0048"
down_revision = "0047"
branch_labels = None
depends_on = None

def upgrade():
    op.create_table("assessment_audiences",
        sa.Column("assessment_id", sa.Uuid(), sa.ForeignKey("mcq_assessment_sets.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("worker_id", sa.Uuid(), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("order_ids", sa.JSON(), nullable=False))
    op.create_index("ix_assessment_audiences_worker_id", "assessment_audiences", ["worker_id"])

def downgrade():
    op.drop_table("assessment_audiences")
