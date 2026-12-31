import os, re, uuid
from pathlib import Path
from typing import BinaryIO

MAX_UPLOAD_BYTES = int(os.getenv("MAX_UPLOAD_BYTES", str(30 * 1024 * 1024)))
LOCAL_ROOT = Path(os.getenv("PXL_LOCAL_STORAGE", "/tmp/pxl-uploads")).resolve()

def safe_name(name: str) -> str:
    name = Path(name or "upload.bin").name
    name = re.sub(r"[^A-Za-z0-9._-]+", "_", name).strip("._")
    return (name or "upload.bin")[:180]

def put_object(data: bytes, filename: str, content_type: str) -> tuple[str, str]:
    if len(data) > MAX_UPLOAD_BYTES:
        raise ValueError(f"File exceeds {MAX_UPLOAD_BYTES} byte upload limit")
    key = f"users/{uuid.uuid4().hex}/{safe_name(filename)}"
    bucket = os.getenv("S3_BUCKET")
    if bucket:
        import boto3
        client = boto3.client(
            "s3",
            endpoint_url=os.getenv("S3_ENDPOINT_URL") or None,
            region_name=os.getenv("S3_REGION", "auto"),
            aws_access_key_id=os.getenv("S3_ACCESS_KEY_ID"),
            aws_secret_access_key=os.getenv("S3_SECRET_ACCESS_KEY"),
        )
        client.put_object(Bucket=bucket, Key=key, Body=data, ContentType=content_type)
        # Keep object private. Application issues short-lived signed URLs on demand.
        return key, "s3"
    LOCAL_ROOT.mkdir(parents=True, exist_ok=True)
    path = (LOCAL_ROOT / key).resolve()
    if LOCAL_ROOT not in path.parents:
        raise ValueError("Invalid storage key")
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(data)
    return key, "local"

def get_object(key: str) -> bytes:
    if not key or ".." in Path(key).parts or key.startswith("/"):
        raise ValueError("Invalid storage key")
    bucket = os.getenv("S3_BUCKET")
    if bucket:
        import boto3
        client = boto3.client(
            "s3", endpoint_url=os.getenv("S3_ENDPOINT_URL") or None,
            region_name=os.getenv("S3_REGION", "auto"),
            aws_access_key_id=os.getenv("S3_ACCESS_KEY_ID"),
            aws_secret_access_key=os.getenv("S3_SECRET_ACCESS_KEY"),
        )
        return client.get_object(Bucket=bucket, Key=key)["Body"].read()
    path = (LOCAL_ROOT / key).resolve()
    if LOCAL_ROOT not in path.parents or not path.is_file():
        raise FileNotFoundError(key)
    return path.read_bytes()

def delete_object(key: str) -> None:
    if not key or ".." in Path(key).parts or key.startswith("/"):
        raise ValueError("Invalid storage key")
    bucket = os.getenv("S3_BUCKET")
    if bucket:
        import boto3
        client = boto3.client(
            "s3", endpoint_url=os.getenv("S3_ENDPOINT_URL") or None,
            region_name=os.getenv("S3_REGION", "auto"),
            aws_access_key_id=os.getenv("S3_ACCESS_KEY_ID"),
            aws_secret_access_key=os.getenv("S3_SECRET_ACCESS_KEY"),
        )
        client.delete_object(Bucket=bucket, Key=key)
        return
    path = (LOCAL_ROOT / key).resolve()
    if LOCAL_ROOT not in path.parents:
        raise ValueError("Invalid storage key")
    path.unlink(missing_ok=True)
