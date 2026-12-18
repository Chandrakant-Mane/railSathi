from abc import ABC, abstractmethod
from ocr_service.dto.extracted_ticket_dto import ExtractedTicketDTO


class IVisionClient(ABC):
    """Interface for Vision AI providers (Amazon Bedrock primary, Google Gemini fallback)."""

    @abstractmethod
    def extract_ticket_data(
        self,
        image_bytes: bytes,
        mime_type: str,
        document_kind: str = "TICKET",
    ) -> ExtractedTicketDTO:
        """Analyze a ticket/pass image and return structured ExtractedTicketDTO."""
        raise NotImplementedError
