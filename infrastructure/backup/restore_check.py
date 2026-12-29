"""Restore into a uniquely named disposable database. Never overwrite the live database."""
import os
import subprocess
import tempfile
import uuid
from pathlib import Path

def check():
    name='lexscribe_restore_check_'+uuid.uuid4().hex
    if not os.environ.get('RESTORE_CHECK_PGHOST'):raise RuntimeError('Set a separate restore-check PostgreSQL host')
    env={**os.environ,'PGHOST':os.environ['RESTORE_CHECK_PGHOST']}
    with tempfile.TemporaryDirectory(prefix='lexscribe-restore-') as folder:
        subprocess.run(['restic','restore','latest','--tag','lexscribe-daily','--target',folder],check=True)
        dumps=list(Path(folder).rglob('database.dump'))
        if len(dumps)!=1:raise RuntimeError('Expected one database dump')
        subprocess.run(['createdb',name],env=env,check=True)
        try:
            subprocess.run(['pg_restore','--exit-on-error','--no-owner','--dbname',name,str(dumps[0])],env=env,check=True)
            subprocess.run(['psql','--dbname',name,'--set','ON_ERROR_STOP=1','--command','SELECT version_num FROM alembic_version; SELECT count(*) FROM orders; SELECT count(*) FROM audit_log;'],env=env,check=True)
        finally:
            subprocess.run(['dropdb',name],env=env,check=True)
    print('Restore check passed')

if __name__=='__main__':check()
