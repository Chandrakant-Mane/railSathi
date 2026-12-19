import logging
from uuid import uuid4
from botocore.exceptions import BotoCoreError, ClientError, NoCredentialsError

from ocr_service.config.app_config import AppConfig
from ocr_service.constant.error_code_enum import ErrorCodeEnum
from ocr_service.dto.extracted_ticket_dto import ExtractedTicketDTO
from ocr_service.exception.custom_exception import AppException
from ocr_service.service.interfaces.i_ocr_service import IOCRService
from ocr_service.service.interfaces.i_vision_client import IVisionClient
from ocr_service.util.s3_presign_util import StorageUtil, mime_to_extension

logger = logging.getLogger("ocr_service.service")


class OCRServiceImpl(IOCRService):
    """Orchestrates upload validation, storage retrieval, and Bedrock -> Gemini failover."""

    def __init__(
        self,
        config: AppConfig,
        storage_util: StorageUtil,
        bedrock_client: IVisionClient,
        gemini_client: IVisionClient,
    ) -> None:
        self._config = config
        self._storage = storage_util
        self._bedrock = bedrock_client
        self._gemini = gemini_client

    def generate_presigned_url(
        self,
        user_id: str,
        file_name: str,
        mime_type: str,
        size_bytes: int,
    ) -> dict:
        if mime_type not in self._config.allowed_mime_types:
            allowed = ", ".join(self._config.allowed_mime_types)
            raise AppException(
                ErrorCodeEnum.UNSUPPORTED_MIME,
                f"Unsupported file type ({mime_type}). Allowed: {allowed}",
            )

        if size_bytes <= 0 or size_bytes > self._config.max_file_size_bytes:
            max_mb = round(self._config.max_file_size_bytes / (1024 * 1024))
            raise AppException(
                ErrorCodeEnum.FILE_TOO_LARGE,
                f"File exceeds maximum size limit of {max_mb} MB",
            )

        ext = mime_to_extension(mime_type)
        document_id = f"doc_{uuid4().hex[:12]}"
        s3_key = f"uploads/{user_id}/{uuid4().hex}.{ext}"
        upload_url = self._storage.generate_upload_url(s3_key, mime_type)

        return {
            "uploadUrl": upload_url,
            "documentId": document_id,
            "s3Key": s3_key,
        }

    def extract_from_s3(
        self,
        user_id: str,
        s3_key: str,
        document_id: str | None = None,
        document_kind: str = "TICKET",
    ) -> ExtractedTicketDTO:
        expected_prefix = f"uploads/{user_id}/"
        if not s3_key.startswith(expected_prefix):
            raise AppException(
                ErrorCodeEnum.UNAUTHORIZED,
                "Access denied for the requested document key.",
            )

        image_bytes, mime_type = self._storage.fetch_object_bytes(s3_key)
        dto = self._run_vision_with_fallback(image_bytes, mime_type, document_kind)

        if document_kind == "PASS" and dto.passType in ("IRCTC_ETICKET", "UTS_TICKET"):
            raise AppException(
                ErrorCodeEnum.NOT_A_TICKET,
                "Uploaded image is a train ticket, not a season pass. Please upload it in Scan Ticket.",
            )

        if document_kind == "TICKET" and dto.passType == "MONTHLY_UTS_SEASON":
            raise AppException(
                ErrorCodeEnum.NOT_A_TICKET,
                "Uploaded image is a season pass, not a train ticket. Please upload it in Passes.",
            )

        if not dto.isValidTicket:
            msg = (
                "Uploaded image is not a valid railway pass."
                if document_kind == "PASS"
                else "Uploaded image is not a valid train ticket."
            )
            raise AppException(ErrorCodeEnum.NOT_A_TICKET, msg)

        dto.documentId = document_id
        return dto

    def _run_vision_with_fallback(
        self,
        image_bytes: bytes,
        mime_type: str,
        document_kind: str,
    ) -> ExtractedTicketDTO:
        if self._config.bedrock_enabled:
            try:
                return self._bedrock.extract_ticket_data(
                    image_bytes=image_bytes,
                    mime_type=mime_type,
                    document_kind=document_kind,
                )
            except (
                ClientError,
                BotoCoreError,
                NoCredentialsError,
                TimeoutError,
                RuntimeError,
                ValueError,
            ) as exc:
                logger.warning(
                    "Bedrock primary vision failed (%s); failing over to Gemini.",
                    exc,
                )

        return self._gemini.extract_ticket_data(
            image_bytes=image_bytes,
            mime_type=mime_type,
            document_kind=document_kind,
        )
