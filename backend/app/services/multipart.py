"""Resumable private uploads. Object assembly is verified server-side before scanning."""
import math

from botocore.exceptions import ClientError

from app.core.config import get_settings
from app.core.errors import Conflict, NotFound
from app.models import MediaFile, MultipartUpload
from app.security.signing import _r2_client

PART_SIZE=16*1024*1024

def start(db,media):
    result=_r2_client().create_multipart_upload(Bucket=get_settings().r2_bucket,Key=media.r2_key,ContentType=media.mime_type)
    row=MultipartUpload(media_id=media.id,upload_id=result["UploadId"],part_size=PART_SIZE);db.add(row);db.flush()
    return {"id":str(media.id),"multipart":True,"part_size":PART_SIZE,"parts":math.ceil(media.size_bytes/PART_SIZE),"url":"","headers":{}}

def owned(db,order,identity):
    media=db.get(MediaFile,identity);row=db.get(MultipartUpload,identity)
    if not media or media.order_id!=order.id or not row:raise NotFound("Upload not found")
    return media,row

def part(db,order,identity,number):
    media,row=owned(db,order,identity)
    if row.completed:raise Conflict("Upload already assembled")
    if not 1<=number<=math.ceil(media.size_bytes/row.part_size):raise NotFound("Part not found")
    url=_r2_client().generate_presigned_url("upload_part",Params={"Bucket":get_settings().r2_bucket,"Key":media.r2_key,"UploadId":row.upload_id,"PartNumber":number},ExpiresIn=get_settings().presigned_url_ttl_seconds)
    return {"url":url}

def assemble(db,order,identity):
    media,row=owned(db,order,identity)
    if row.completed:return
    client=_r2_client();params={"Bucket":get_settings().r2_bucket,"Key":media.r2_key,"UploadId":row.upload_id}
    parts=[]
    try:
        for page in client.get_paginator("list_parts").paginate(**params):parts.extend(page.get("Parts",[]))
    except ClientError as exc:
        if exc.response["Error"]["Code"]!="NoSuchUpload":raise
        # A lost response after successful completion is safe to retry; the object still goes through a full scan.
        if client.head_object(Bucket=params["Bucket"],Key=params["Key"])["ContentLength"]!=media.size_bytes:raise Conflict("Upload size changed")
        row.completed=True;db.commit();return
    expected=math.ceil(media.size_bytes/row.part_size)
    if len(parts)!=expected or sum(p["Size"] for p in parts)!=media.size_bytes or [p["PartNumber"] for p in parts]!=list(range(1,expected+1)):raise Conflict("Upload is incomplete. Retry missing parts.")
    client.complete_multipart_upload(**params,MultipartUpload={"Parts":[{"PartNumber":p["PartNumber"],"ETag":p["ETag"]} for p in parts]})
    row.completed=True;db.commit()


def abort(db, media):
    row = db.get(MultipartUpload, media.id)
    if row is None or row.completed:
        return
    try:
        _r2_client().abort_multipart_upload(Bucket=get_settings().r2_bucket, Key=media.r2_key, UploadId=row.upload_id)
    except ClientError as exc:
        if exc.response["Error"]["Code"] != "NoSuchUpload":
            raise
    db.delete(row)
