"""compulsory username for greetings

Revision ID: 0006
Revises: 0005

Adds users.username (unique). Existing rows are backfilled from the second word of
full_name when present (e.g. "Kelvin Kibiru" → "Kibiru"), otherwise the first word
or the email local-part. New accounts must set username explicitly.
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0006"
down_revision: str | None = "0005"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("users", sa.Column("username", sa.String(length=64), nullable=True))

    # Backfill: prefer second name (surname-style), else first token, else email local-part.
    op.execute(
        """
        UPDATE users
        SET username = CASE
          WHEN cardinality(string_to_array(trim(full_name), ' ')) >= 2
            THEN split_part(trim(full_name), ' ', 2)
          WHEN trim(full_name) <> ''
            THEN split_part(trim(full_name), ' ', 1)
          ELSE split_part(email, '@', 1)
        END
        WHERE username IS NULL
        """
    )
    # Ensure uniqueness if two users share a second name.
    op.execute(
        """
        UPDATE users u
        SET username = u.username || '-' || substr(replace(u.id::text, '-', ''), 1, 6)
        WHERE u.id IN (
          SELECT id FROM (
            SELECT id, row_number() OVER (PARTITION BY lower(username) ORDER BY created_at, id) AS rn
            FROM users
          ) d
          WHERE rn > 1
        )
        """
    )
    op.alter_column("users", "username", nullable=False)
    op.create_index("ix_users_username", "users", ["username"], unique=True)


def downgrade() -> None:
    op.drop_index("ix_users_username", table_name="users")
    op.drop_column("users", "username")
