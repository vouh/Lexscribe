"""Small migration helpers; permission grants remain explicit in each revision."""

import uuid

import sqlalchemy as sa


def permissions(connection, entries, roles=None):
    table = sa.table("permissions", sa.column("id", sa.String()), sa.column("category", sa.String()), sa.column("label", sa.String()), sa.column("sort_order", sa.Integer()))
    role = sa.table("access_roles", sa.column("id", sa.Uuid()), sa.column("name", sa.String()), sa.column("is_read_only", sa.Boolean()), sa.column("created_at", sa.DateTime()))
    grants = sa.table("access_role_permissions", sa.column("role_id", sa.Uuid()), sa.column("permission_id", sa.String()))
    for key, category, label in entries:
        if connection.scalar(sa.select(table.c.id).where(table.c.id == key)) is None:
            connection.execute(table.insert().values(id=key, category=category, label=label, sort_order=1000))
    admin_ids = list(connection.scalars(sa.select(role.c.id).where(sa.func.lower(role.c.name) == "admin")))
    targets = [(identity, [row[0] for row in entries]) for identity in admin_ids]
    for name, chosen in (roles or {}).items():
        identity = connection.scalar(sa.select(role.c.id).where(role.c.name == name))
        if identity is None:
            identity = uuid.uuid4()
            connection.execute(role.insert().values(id=identity, name=name, is_read_only=False, created_at=sa.func.now()))
        targets.append((identity, chosen))
    for identity, chosen in targets:
        for key in chosen:
            if connection.scalar(sa.select(grants.c.permission_id).where(grants.c.role_id == identity, grants.c.permission_id == key)) is None:
                connection.execute(grants.insert().values(role_id=identity, permission_id=key))
