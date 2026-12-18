import logging
import boto3
from botocore.config import Config as BotoConfig

from ocr_service.config.app_config import AppConfig
from ocr_service.dto.extracted_ticket_dto import ExtractedTicketDTO
from ocr_service.service.impl.vision_prompt_helper import (
    build_extraction_prompt,
    parse_vision_response,
)
from ocr_service.service.interfaces.i_vision_client import IVisionClient

logger = logging.getLogger("ocr_service.bedrock")

_MIME_TO_BEDROCK_FORMAT = {
    "image/jpeg": "jpeg",
    "image/png": "png",
    "image/webp": "webp",
}


class BedrockVisionClient(IVisionClient):
    """Primary Vision AI client using Amazon Bedrock Converse API."""

    def __init__(self, config: AppConfig) -> None:
        self._config = config
        boto_cfg = BotoConfig(
            connect_timeout=config.vision_timeout_seconds,
            read_timeout=config.vision_timeout_seconds,
            retries={"max_attempts": 1, "mode": "standard"},
        )
        self._client = boto3.client(
            "bedrock-runtime",
            region_name=config.aws_region,
            config=boto_cfg,
        )

    def extract_ticket_data(
        self,
        image_bytes: bytes,
        mime_type: str,
        document_kind: str = "TICKET",
    ) -> ExtractedTicketDTO:
        prompt = build_extraction_prompt(document_kind)

        if mime_type == "application/pdf":
            media_block = {
                "document": {
                    "format": "pdf",
                    "name": "ticket_document",
                    "source": {"bytes": image_bytes},
                }
            }
        else:
            img_format = _MIME_TO_BEDROCK_FORMAT.get(mime_type, "jpeg")
            media_block = {
                "image": {
                    "format": img_format,
                    "source": {"bytes": image_bytes},
                }
            }

        response = self._client.converse(
            modelId=self._config.bedrock_model_id,
            messages=[
                {
                    "role": "user",
                    "content": [
                        media_block,
                        {"text": prompt},
                    ],
                }
            ],
            inferenceConfig={"maxTokens": 1024, "temperature": 0.0},
        )

        content_blocks = response.get("output", {}).get("message", {}).get("content", [])
        raw_text = "".join(
            block.get("text", "") for block in content_blocks if "text" in block
        )
        if not raw_text:
            raise RuntimeError("Empty response returned by Amazon Bedrock.")

        logger.info("Bedrock extraction succeeded using model %s", self._config.bedrock_model_id)
        return parse_vision_response(raw_text)
