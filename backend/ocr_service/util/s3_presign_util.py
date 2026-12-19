import json
from pathlib import Path
from typing import Tuple
import boto3
from botocore.config import Config
from botocore.exceptions import BotoCoreError, ClientError

from ocr_service.config.app_config import AppConfig
from ocr_service.constant.error_code_enum import ErrorCodeEnum
from ocr_service.exception.custom_exception import AppException

_MIME_TO_EXT = {
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
    "application/pdf": "pdf",
}

_EXT_TO_MIME = {
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".png": "image/png",
    ".webp": "image/webp",
    ".pdf": "application/pdf",
}


def mime_to_extension(mime_type: str) -> str:
    """Return canonical file extension for an allowed MIME type."""
    return _MIME_TO_EXT.get(mime_type, "jpg")


class StorageUtil:
    """Handles S3 presigned URLs/reads in AWS and local disk storage in local mode."""

    def __init__(self, config: AppConfig) -> None:
        self._config = config
        self._s3_client = None
        if not config.local_mode and config.s3_bucket_name:
            self._s3_client = boto3.client(
                "s3",
                region_name=config.aws_region,
                endpoint_url=f"https://s3.{config.aws_region}.amazonaws.com",
                config=Config(signature_version="s3v4", s3={"addressing_style": "virtual"}),
            )

    def _resolve_local_path(self, s3_key: str) -> Path:
        base_dir = Path(self._config.local_upload_dir).resolve()
        target_path = (base_dir / s3_key).resolve()
        if not str(target_path).startswith(str(base_dir)):
            raise AppException(ErrorCodeEnum.INVALID_FILE, "Invalid s3Key path.")
        return target_path

    def generate_upload_url(self, s3_key: str, mime_type: str) -> str:
        """Return S3 presigned PUT URL or local upload endpoint URL."""
        if self._config.local_mode or self._s3_client is None:
            base = self._config.local_base_url.rstrip("/")
            return f"{base}/api/v1/documents/local-upload/{s3_key}"

        try:
            return self._s3_client.generate_presigned_url(
                ClientMethod="put_object",
                Params={
                    "Bucket": self._config.s3_bucket_name,
                    "Key": s3_key,
                    "ContentType": mime_type,
                },
                ExpiresIn=self._config.presign_expiry_seconds,
            )
        except (ClientError, BotoCoreError) as exc:
            raise AppException(
                ErrorCodeEnum.INTERNAL_ERROR,
                f"Failed to generate S3 upload URL: {exc}",
            ) from exc

    def save_local_object(self, s3_key: str, data: bytes, mime_type: str) -> None:
        """Persist uploaded bytes to local disk in local testing mode."""
        if len(data) == 0:
            raise AppException(ErrorCodeEnum.INVALID_FILE, "Uploaded file is empty.")
        if len(data) > self._config.max_file_size_bytes:
            raise AppException(
                ErrorCodeEnum.FILE_TOO_LARGE,
                f"File exceeds maximum size limit of {self._config.max_file_size_bytes} bytes.",
            )
        if mime_type and mime_type not in self._config.allowed_mime_types:
            raise AppException(
                ErrorCodeEnum.UNSUPPORTED_MIME,
                f"Unsupported file type ({mime_type}).",
            )

        target_path = self._resolve_local_path(s3_key)
        target_path.parent.mkdir(parents=True, exist_ok=True)
        target_path.write_bytes(data)

        meta_path = target_path.with_suffix(target_path.suffix + ".meta.json")
        meta_path.write_text(json.dumps({"mimeType": mime_type}), encoding="utf-8")

    def fetch_object_bytes(self, s3_key: str) -> Tuple[bytes, str]:
        """Fetch object bytes and MIME type from S3 or local disk."""
        if self._config.local_mode or self._s3_client is None:
            target_path = self._resolve_local_path(s3_key)
            if not target_path.is_file():
                raise AppException(
                    ErrorCodeEnum.NOT_FOUND,
                    f"Uploaded document not found for key '{s3_key}'.",
                )
            mime_type = _EXT_TO_MIME.get(target_path.suffix.lower(), "image/jpeg")
            meta_path = target_path.with_suffix(target_path.suffix + ".meta.json")
            if meta_path.is_file():
                try:
                    meta = json.loads(meta_path.read_text(encoding="utf-8"))
                    if meta.get("mimeType"):
                        mime_type = meta["mimeType"]
                except (json.JSONDecodeError, OSError):
                    pass
            return target_path.read_bytes(), mime_type

        try:
            response = self._s3_client.get_object(
                Bucket=self._config.s3_bucket_name,
                Key=s3_key,
            )
            body = response["Body"].read()
            content_type = response.get("ContentType") or "image/jpeg"
            return body, content_type
        except ClientError as exc:
            error_code = exc.response.get("Error", {}).get("Code", "")
            if error_code in ("NoSuchKey", "404"):
                raise AppException(
                    ErrorCodeEnum.NOT_FOUND,
                    f"Uploaded document not found in S3 for key '{s3_key}'.",
                ) from exc
            raise AppException(
                ErrorCodeEnum.INTERNAL_ERROR,
                f"Failed to read document from S3: {exc}",
            ) from exc
