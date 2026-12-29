"""order controls."""
from alembic import op
revision='0042'
down_revision='0041'
branch_labels=None
depends_on=None

def upgrade():
    op.execute('\nCREATE TABLE order_controls (\n\torder_id UUID NOT NULL, \n\tconfirmed_by UUID, \n\tconfirmed_at TIMESTAMP WITH TIME ZONE, \n\tallowed_countries JSON NOT NULL, \n\texcluded_experts JSON NOT NULL, \n\tpage_cap INTEGER, \n\textra_page_rate NUMERIC(12, 2), \n\tfinal_page_count INTEGER, \n\tdelivery_response VARCHAR(20), \n\tresponded_at TIMESTAMP WITH TIME ZONE, \n\tterms_snapshot JSON NOT NULL, \n\tcreated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, \n\tupdated_at TIMESTAMP WITH TIME ZONE, \n\tPRIMARY KEY (order_id), \n\tFOREIGN KEY(order_id) REFERENCES orders (id), \n\tFOREIGN KEY(confirmed_by) REFERENCES users (id)\n)\n\n')
    op.execute('\nCREATE TABLE processing_terms (\n\tversion VARCHAR(40) NOT NULL, \n\twording TEXT NOT NULL, \n\tcountries JSON NOT NULL, \n\tactive BOOLEAN NOT NULL, \n\tapproved_by UUID NOT NULL, \n\tid UUID NOT NULL, \n\tcreated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, \n\tupdated_at TIMESTAMP WITH TIME ZONE, \n\tPRIMARY KEY (id), \n\tUNIQUE (version), \n\tFOREIGN KEY(approved_by) REFERENCES users (id)\n)\n\n')
    op.execute('\nCREATE TABLE page_charges (\n\torder_id UUID NOT NULL, \n\tquote_id UUID NOT NULL, \n\tpage_count INTEGER NOT NULL, \n\tpage_cap INTEGER NOT NULL, \n\textra_page_rate NUMERIC(12, 2) NOT NULL, \n\tamount NUMERIC(12, 2) NOT NULL, \n\tcurrency VARCHAR(3) NOT NULL, \n\tapproved_at TIMESTAMP WITH TIME ZONE, \n\tapproved_by UUID, \n\tid UUID NOT NULL, \n\tcreated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, \n\tupdated_at TIMESTAMP WITH TIME ZONE, \n\tPRIMARY KEY (id), \n\tFOREIGN KEY(order_id) REFERENCES orders (id), \n\tUNIQUE (quote_id), \n\tFOREIGN KEY(quote_id) REFERENCES quotes (id), \n\tFOREIGN KEY(approved_by) REFERENCES users (id)\n)\n\n')
    op.execute('CREATE INDEX ix_page_charges_order_id ON page_charges (order_id)')
    op.execute('\nCREATE TABLE multipart_uploads (\n\tmedia_id UUID NOT NULL, \n\tupload_id VARCHAR(500) NOT NULL, \n\tpart_size INTEGER NOT NULL, \n\tcompleted BOOLEAN NOT NULL, \n\tcreated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, \n\tupdated_at TIMESTAMP WITH TIME ZONE, \n\tPRIMARY KEY (media_id), \n\tFOREIGN KEY(media_id) REFERENCES media_files (id)\n)\n\n')

def downgrade():
    op.drop_table('multipart_uploads')
    op.drop_table('page_charges')
    op.drop_table('processing_terms')
    op.drop_table('order_controls')
