"""Extra files on a finished transcript, and when it was emailed to the client."""

import sqlalchemy as sa
from alembic import op

revision = "0025"
down_revision = "0024"
branch_labels = depends_on = None


def upgrade():
    op.add_column("delivery_versions", sa.Column("emailed_at", sa.DateTime(timezone=True)))
    op.create_table(
        "delivery_attachments",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("delivery_id", sa.Uuid(), sa.ForeignKey("delivery_versions.id"), nullable=False),
        sa.Column("name", sa.String(200), nullable=False),
        sa.Column("size_bytes", sa.Integer(), nullable=False),
        sa.Column("checksum", sa.String(64), nullable=False),
        sa.Column("data", sa.LargeBinary(), nullable=False),
        sa.Column("added_by", sa.Uuid(), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True)),
    )
    op.create_index("ix_delivery_attachments_delivery_id", "delivery_attachments", ["delivery_id"])


def downgrade():
    op.drop_table("delivery_attachments")
    op.drop_column("delivery_versions", "emailed_at")
