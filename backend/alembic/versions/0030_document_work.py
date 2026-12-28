"""Finished files uploaded by workers, deliveries with only one format, and why work was sent back."""

import sqlalchemy as sa

from alembic import op

revision = "0030"
down_revision = "0029"
branch_labels = depends_on = None


def upgrade():
    op.create_table(
        "work_files",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("order_id", sa.Uuid(), sa.ForeignKey("orders.id"), nullable=False, index=True),
        sa.Column("format", sa.String(4), nullable=False),
        sa.Column("name", sa.String(200), nullable=False),
        sa.Column("size_bytes", sa.Integer(), nullable=False),
        sa.Column("checksum", sa.String(64), nullable=False),
        sa.Column("data", sa.LargeBinary(), nullable=False),
        sa.Column("uploaded_by", sa.Uuid(), sa.ForeignKey("users.id"), nullable=False),
        sa.UniqueConstraint("order_id", "format", name="uq_work_file_format"),
    )
    op.add_column("assignments", sa.Column("return_note", sa.Text()))
    op.alter_column("delivery_versions", "pdf", existing_type=sa.LargeBinary(), nullable=True)
    op.alter_column("delivery_versions", "docx", existing_type=sa.LargeBinary(), nullable=True)


def downgrade():
    # Fails while a delivery holds only one format, instead of losing or inventing a file.
    op.alter_column("delivery_versions", "docx", existing_type=sa.LargeBinary(), nullable=False)
    op.alter_column("delivery_versions", "pdf", existing_type=sa.LargeBinary(), nullable=False)
    op.drop_column("assignments", "return_note")
    op.drop_table("work_files")
