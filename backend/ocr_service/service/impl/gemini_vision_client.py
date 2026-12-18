import base64
import logging
import boto3
from botocore.exceptions import BotoCoreError, ClientError
from google import genai

from ocr_service.config.app_config import AppConfig
from ocr_service.constant.error_code_enum import ErrorCodeEnum
from ocr_service.dto.extracted_ticket_dto import ExtractedTicketDTO
from ocr_service.exception.custom_exception import AppException
from ocr_service.service.impl.vision_prompt_helper import (
    EXTRACTION_JSON_SCHEMA,
    build_extraction_prompt,
    parse_vision_response,
)
from ocr_service.service.interfaces.i_vision_client import IVisionClient

logger = logging.getLogger("ocr_service.gemini")


class GeminiVisionClient(IVisionClient):
    """Fallback Vision AI client using Google Gemini Interactions API (google-genai SDK)."""

    def __init__(self, config: AppConfig) -> None:
        self._config = config
        self._cached_api_key: str | None = config.gemini_api_key or None

    def _resolve_api_key(self) -> str:
        if self._cached_api_key:
            return self._cached_api_key

        if self._config.gemini_api_key_param and not self._config.local_mode:
            try:
                ssm = boto3.client("ssm", region_name=self._config.aws_region)
                resp = ssm.get_parameter(
                    Name=self._config.gemini_api_key_param,
                    WithDecryption=True,
                )
                key = resp["Parameter"]["Value"]
                if key:
                    self._cached_api_key = key
                    return key
            except (ClientError, BotoCoreError, KeyError) as exc:
                logger.warning("Failed to fetch Gemini API key from SSM: %s", exc)

        raise AppException(
            ErrorCodeEnum.VISION_UNAVAILABLE,
            "Couldn't auto-read—please enter manually. (GEMINI_API_KEY is not configured.)",
        )

    def extract_ticket_data(
        self,
        image_bytes: bytes,
        mime_type: str,
        document_kind: str = "TICKET",
    ) -> ExtractedTicketDTO:
        api_key = self._resolve_api_key()
        client = genai.Client(
            api_key=api_key,
            http_options={"timeout": self._config.vision_timeout_seconds * 1000},
        )

        b64_data = base64.b64encode(image_bytes).decode("utf-8")
        prompt = build_extraction_prompt(document_kind)
        content_type = "document" if mime_type == "application/pdf" else "image"

        media_part: dict = {"type": content_type, "mime_type": mime_type, "data": b64_data}
        if content_type == "image":
            media_part["resolution"] = "high"

        try:
            interaction = client.interactions.create(
                model=self._config.gemini_model_id,
                input=[
                    media_part,
                    {"type": "text", "text": prompt},
                ],
                response_format={
                    "type": "text",
                    "mime_type": "application/json",
                    "schema": EXTRACTION_JSON_SCHEMA,
                },
                store=False,
            )
        except Exception as exc:
            logger.error("Gemini extraction failed: %s", exc)
            raise AppException(
                ErrorCodeEnum.VISION_UNAVAILABLE,
                "Couldn't auto-read—please enter manually.",
            ) from exc

        raw_text = interaction.output_text or ""
        if not raw_text:
            raise AppException(
                ErrorCodeEnum.VISION_UNAVAILABLE,
                "Couldn't auto-read—please enter manually.",
            )

        logger.info("Gemini fallback extraction succeeded using %s", self._config.gemini_model_id)
        return parse_vision_response(raw_text)
