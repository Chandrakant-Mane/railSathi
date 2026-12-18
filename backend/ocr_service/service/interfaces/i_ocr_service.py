from abc import ABC, abstractmethod
from ocr_service.dto.extracted_ticket_dto import ExtractedTicketDTO


class IOCRService(ABC):
    """Interface for OCR presigned upload and extraction orchestration."""

    @abstractmethod
    def generate_presigned_url(
        self,
        user_id: str,
        file_name: str,
        mime_type: str,
        size_bytes: int,
    ) -> dict:
        """Validate file metadata and generate an upload URL + documentId + s3Key."""
        raise NotImplementedError

    @abstractmethod
    def extract_from_s3(
        self,
        user_id: str,
        s3_key: str,
        document_id: str | None = None,
        document_kind: str = "TICKET",
    ) -> ExtractedTicketDTO:
        """Fetch uploaded image, run primary/fallback Vision AI, and return ExtractedTicketDTO."""
        raise NotImplementedError
