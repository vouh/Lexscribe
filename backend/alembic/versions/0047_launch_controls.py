"""launch controls."""
from alembic import op
from app.migration_tools import permissions
revision='0047'
down_revision='0046'
branch_labels=None
depends_on=None

def upgrade():
    op.execute('\nCREATE TABLE retention_rules (\n\tdata_type VARCHAR(20) NOT NULL, \n\tdays INTEGER NOT NULL, \n\tclient_id UUID, \n\tenabled BOOLEAN NOT NULL, \n\tcreated_by UUID NOT NULL, \n\tid UUID NOT NULL, \n\tcreated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, \n\tupdated_at TIMESTAMP WITH TIME ZONE, \n\tPRIMARY KEY (id), \n\tFOREIGN KEY(client_id) REFERENCES users (id), \n\tFOREIGN KEY(created_by) REFERENCES users (id)\n)\n\n')
    op.execute('\nCREATE TABLE legal_holds (\n\torder_id UUID, \n\tclient_id UUID, \n\treason TEXT NOT NULL, \n\tactive BOOLEAN NOT NULL, \n\tcreated_by UUID NOT NULL, \n\tid UUID NOT NULL, \n\tcreated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, \n\tupdated_at TIMESTAMP WITH TIME ZONE, \n\tPRIMARY KEY (id), \n\tFOREIGN KEY(order_id) REFERENCES orders (id), \n\tFOREIGN KEY(client_id) REFERENCES users (id), \n\tFOREIGN KEY(created_by) REFERENCES users (id)\n)\n\n')
    op.execute('\nCREATE TABLE retention_runs (\n\tmode VARCHAR(10) NOT NULL, \n\tcandidates JSON NOT NULL, \n\tdeleted JSON NOT NULL, \n\tid UUID NOT NULL, \n\tcreated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, \n\tupdated_at TIMESTAMP WITH TIME ZONE, \n\tPRIMARY KEY (id)\n)\n\n')
    op.execute('\nCREATE TABLE audit_archives (\n\tobject_key VARCHAR(500) NOT NULL, \n\tprevious_hash VARCHAR(64) NOT NULL, \n\tcontent_hash VARCHAR(64) NOT NULL, \n\trecord_count INTEGER NOT NULL, \n\tid UUID NOT NULL, \n\tcreated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, \n\tupdated_at TIMESTAMP WITH TIME ZONE, \n\tPRIMARY KEY (id), \n\tUNIQUE (object_key), \n\tUNIQUE (content_hash)\n)\n\n')
    op.execute('\nCREATE TABLE audit_archive_items (\n\taudit_id UUID NOT NULL, \n\tarchive_id UUID NOT NULL, \n\tPRIMARY KEY (audit_id), \n\tFOREIGN KEY(audit_id) REFERENCES audit_log (id), \n\tFOREIGN KEY(archive_id) REFERENCES audit_archives (id)\n)\n\n')
    permissions(op.get_bind(), [('orders.files', 'Orders', 'Open private case files, identities and transcripts')])
    op.execute("DELETE FROM access_role_permissions WHERE permission_id='orders.files' AND role_id IN (SELECT id FROM access_roles WHERE lower(name) IN ('finance','support agent'))")
    op.execute("CREATE FUNCTION protect_audit_log() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'audit_log is append-only'; END $$")
    op.execute("CREATE TRIGGER audit_log_append_only BEFORE UPDATE OR DELETE ON audit_log FOR EACH ROW EXECUTE FUNCTION protect_audit_log()")

def downgrade():
    op.execute("DROP TRIGGER audit_log_append_only ON audit_log")
    op.execute("DROP FUNCTION protect_audit_log()")
    op.drop_table('audit_archive_items')
    op.drop_table('audit_archives')
    op.drop_table('retention_runs')
    op.drop_table('legal_holds')
    op.drop_table('retention_rules')
