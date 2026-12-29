"""certification."""
from alembic import op
revision='0043'
down_revision='0042'
branch_labels=None
depends_on=None

def upgrade():
    op.execute('\nCREATE TABLE certifier_credentials (\n\tworker_id UUID NOT NULL, \n\tkind VARCHAR(30) NOT NULL, \n\tnumber VARCHAR(120) NOT NULL, \n\tevidence TEXT NOT NULL, \n\texpires_on DATE NOT NULL, \n\tverified BOOLEAN NOT NULL, \n\tverified_by UUID, \n\tid UUID NOT NULL, \n\tcreated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, \n\tupdated_at TIMESTAMP WITH TIME ZONE, \n\tPRIMARY KEY (id), \n\tFOREIGN KEY(worker_id) REFERENCES users (id), \n\tFOREIGN KEY(verified_by) REFERENCES users (id)\n)\n\n')
    op.execute('CREATE INDEX ix_certifier_credentials_worker_id ON certifier_credentials (worker_id)')
    op.execute('\nCREATE TABLE certificate_wordings (\n\tkind VARCHAR(30) NOT NULL, \n\twording TEXT NOT NULL, \n\tapproved_by UUID NOT NULL, \n\tid UUID NOT NULL, \n\tcreated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, \n\tupdated_at TIMESTAMP WITH TIME ZONE, \n\tPRIMARY KEY (id), \n\tFOREIGN KEY(approved_by) REFERENCES users (id)\n)\n\n')
    op.execute('CREATE INDEX ix_certificate_wordings_kind ON certificate_wordings (kind)')
    op.execute('\nCREATE TABLE transcript_certificates (\n\torder_id UUID NOT NULL, \n\tassignment_id UUID NOT NULL, \n\tsigned_by UUID NOT NULL, \n\tcredential_id UUID NOT NULL, \n\twording_id UUID NOT NULL, \n\tsource_hash VARCHAR(64) NOT NULL, \n\tsignature VARCHAR(200) NOT NULL, \n\tsnapshot JSON NOT NULL, \n\tsigned_at TIMESTAMP WITH TIME ZONE NOT NULL, \n\tid UUID NOT NULL, \n\tcreated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, \n\tupdated_at TIMESTAMP WITH TIME ZONE, \n\tPRIMARY KEY (id), \n\tFOREIGN KEY(order_id) REFERENCES orders (id), \n\tFOREIGN KEY(assignment_id) REFERENCES assignments (id), \n\tFOREIGN KEY(signed_by) REFERENCES users (id), \n\tFOREIGN KEY(credential_id) REFERENCES certifier_credentials (id), \n\tFOREIGN KEY(wording_id) REFERENCES certificate_wordings (id)\n)\n\n')
    op.execute('CREATE INDEX ix_transcript_certificates_order_id ON transcript_certificates (order_id)')

def downgrade():
    op.drop_table('transcript_certificates')
    op.drop_table('certificate_wordings')
    op.drop_table('certifier_credentials')
