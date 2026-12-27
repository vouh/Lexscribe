"""Separate client and worker resource libraries with private scanned attachments."""

import sqlalchemy as sa

from alembic import op

revision = "0016"
down_revision = "0015"
branch_labels = depends_on = None


def upgrade():
    op.add_column(
        "resource_notes", sa.Column("audience", sa.String(16), nullable=False, server_default="worker")
    )
    for name, kind in [
        ("attachment_key", sa.String(500)),
        ("attachment_name", sa.String(200)),
        ("attachment_mime", sa.String(100)),
        ("attachment_size", sa.BigInteger()),
        ("attachment_status", sa.String(20)),
        ("attachment_checksum", sa.String(64)),
    ]:
        op.add_column("resource_notes", sa.Column(name, kind, nullable=True))
    op.create_index("ix_resource_notes_audience", "resource_notes", ["audience"])


def downgrade():
    op.drop_index("ix_resource_notes_audience", table_name="resource_notes")
    for name in [
        "attachment_checksum",
        "attachment_status",
        "attachment_size",
        "attachment_mime",
        "attachment_name",
        "attachment_key",
        "audience",
    ]:
        op.drop_column("resource_notes", name)
