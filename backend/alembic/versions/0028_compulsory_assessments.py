"""Assessments an administrator makes compulsory before workers can work."""

import sqlalchemy as sa

from alembic import op

revision = "0028"
down_revision = "0027"
branch_labels = depends_on = None


def upgrade():
    op.add_column("mcq_assessment_sets", sa.Column("is_compulsory", sa.Boolean(), nullable=False, server_default="false"))


def downgrade():
    op.drop_column("mcq_assessment_sets", "is_compulsory")
