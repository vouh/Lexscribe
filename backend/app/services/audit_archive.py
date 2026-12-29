"""Hash-chained audit batches in a separate, compliance-locked object store."""
import hashlib
import json
from datetime import UTC, datetime, timedelta

from sqlalchemy import select

from app.core.config import get_settings
from app.core.errors import Conflict
from app.models import AuditArchive, AuditArchiveItem, AuditLog, OperationalSetting


def client():
    import boto3
    s=get_settings()
    if not s.audit_archive_bucket or not s.audit_archive_access_key_id or not s.audit_archive_secret_access_key or s.audit_archive_retention_days<1:raise Conflict('Locked audit storage is not configured')
    if s.audit_archive_bucket==s.r2_bucket:raise Conflict('Use a separate audit archive bucket')
    return boto3.client('s3',endpoint_url=s.audit_archive_endpoint_url or None,region_name=s.audit_archive_region,aws_access_key_id=s.audit_archive_access_key_id,aws_secret_access_key=s.audit_archive_secret_access_key)

def archive(db,limit=1000):
    s=get_settings();store=client()
    lock=store.get_object_lock_configuration(Bucket=s.audit_archive_bucket)
    if lock.get('ObjectLockConfiguration',{}).get('ObjectLockEnabled')!='Enabled':raise Conflict('Audit archive requires Object Lock')
    if store.get_bucket_versioning(Bucket=s.audit_archive_bucket).get('Status')!='Enabled':raise Conflict('Audit archive requires versioning')
    marker=db.scalar(select(OperationalSetting).where(OperationalSetting.key=='audit_archive_head').with_for_update())
    if marker is None:
        marker=OperationalSetting(key='audit_archive_head',value='0'*64);db.add(marker);db.flush()
    rows=list(db.scalars(select(AuditLog).where(~select(AuditArchiveItem.audit_id).where(AuditArchiveItem.audit_id==AuditLog.id).exists()).order_by(AuditLog.created_at,AuditLog.id).limit(limit)))
    if not rows:return {'records':0}
    previous=marker.value;chain=previous;records=[]
    for row in rows:
        payload={'id':str(row.id),'at':row.created_at.isoformat(),'actor_id':str(row.actor_id) if row.actor_id else None,'action':row.action,'entity_type':row.entity_type,'entity_id':row.entity_id,'metadata':row.meta,'ip':row.ip}
        chain=hashlib.sha256((chain+json.dumps(payload,sort_keys=True,separators=(',',':'),default=str)).encode()).hexdigest()
        records.append({'previous_hash':records[-1]['hash'] if records else previous,'hash':chain,'record':payload})
    body=json.dumps({'previous_hash':previous,'content_hash':chain,'records':records},sort_keys=True,default=str).encode()
    key=f'audit/{previous}-{chain}.json'
    store.put_object(Bucket=s.audit_archive_bucket,Key=key,Body=body,ContentType='application/json',ServerSideEncryption='AES256',ObjectLockMode='COMPLIANCE',ObjectLockRetainUntilDate=datetime.now(UTC)+timedelta(days=s.audit_archive_retention_days))
    # Verify the stored object before acknowledging it in the database.
    stored=store.get_object(Bucket=s.audit_archive_bucket,Key=key)['Body'].read()
    if hashlib.sha256(stored).digest()!=hashlib.sha256(body).digest():raise Conflict('Audit archive verification failed')
    archive=AuditArchive(object_key=key,previous_hash=previous,content_hash=chain,record_count=len(rows));db.add(archive);db.flush()
    db.add_all(AuditArchiveItem(audit_id=row.id,archive_id=archive.id) for row in rows)
    marker.value=chain;db.commit();return {'records':len(rows),'hash':chain}
