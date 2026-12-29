"""Daily encrypted offsite snapshots. Configuration failures stop the job; no plaintext offsite fallback."""
import os
import subprocess
import tempfile
import time
from pathlib import Path
import boto3

def run():
    required=('RESTIC_REPOSITORY','RESTIC_PASSWORD','BACKUP_SOURCE_BUCKET','BACKUP_SOURCE_ACCESS_KEY_ID','BACKUP_SOURCE_SECRET_ACCESS_KEY','PGHOST','PGUSER','PGDATABASE','PGPASSWORD')
    if any(not os.environ.get(key) for key in required):raise RuntimeError('Configure the backup repository, encryption password, database and private file source')
    if os.environ['BACKUP_SOURCE_BUCKET'] in os.environ['RESTIC_REPOSITORY']:raise RuntimeError('Use a separate offsite backup repository')
    subprocess.run(['restic','cat','config'],check=True,stdout=subprocess.DEVNULL)
    source=boto3.client('s3',endpoint_url=os.environ.get('BACKUP_SOURCE_ENDPOINT') or None,aws_access_key_id=os.environ['BACKUP_SOURCE_ACCESS_KEY_ID'],aws_secret_access_key=os.environ['BACKUP_SOURCE_SECRET_ACCESS_KEY'])
    with tempfile.TemporaryDirectory(prefix='lexscribe-backup-') as folder:
        root=Path(folder);dump=root/'database.dump'
        subprocess.run(['pg_dump','--format=custom','--file',str(dump)],check=True)
        files=root/'files';files.mkdir()
        bucket=os.environ['BACKUP_SOURCE_BUCKET']
        for page in source.get_paginator('list_objects_v2').paginate(Bucket=bucket):
            for item in page.get('Contents',[]):
                # S3 keys are untrusted; all restored paths must stay under the staging directory.
                target=(files/item['Key']).resolve()
                if not target.is_relative_to(files.resolve()):raise RuntimeError('Unsafe storage object path')
                target.parent.mkdir(parents=True,exist_ok=True)
                source.download_file(bucket,item['Key'],str(target))
        subprocess.run(['restic','backup','--tag','lexscribe-daily',str(root)],check=True)
        subprocess.run(['restic','check'],check=True)

if __name__=='__main__':
    while True:
        try:run()
        except Exception as exc:
            # Keep secrets and object paths out of shared logs.
            print('Backup failed:',type(exc).__name__,flush=True)
        time.sleep(86400)
