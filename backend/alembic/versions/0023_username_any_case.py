"""Usernames are unique whatever the capitals: Kibiru and kibiru are the same name."""

from alembic import op

revision = "0023"
down_revision = "0022"
branch_labels = depends_on = None


def upgrade():
    # The oldest account keeps the name; later ones that differ only in capitals get a short suffix.
    op.execute(
        "UPDATE users u SET username = left(u.username, 57) || '-' || substr(replace(u.id::text, '-', ''), 1, 6) "
        "WHERE u.id IN (SELECT id FROM (SELECT id, row_number() OVER "
        "(PARTITION BY lower(username) ORDER BY created_at, id) AS n FROM users) d WHERE n > 1)"
    )
    op.execute("CREATE UNIQUE INDEX uq_users_username_lower ON users (lower(username))")


def downgrade():
    op.drop_index("uq_users_username_lower", table_name="users")
