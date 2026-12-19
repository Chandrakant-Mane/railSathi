import logging
import os
from typing import Dict, List
import boto3
from botocore.exceptions import BotoCoreError, ClientError
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

logger = logging.getLogger("translate_service")
router = APIRouter(prefix="/api/v1/translate", tags=["Translation"])

SUPPORTED_LANGUAGES: Dict[str, str] = {
    "en": "English",
    "hi": "Hindi",
    "mr": "Marathi",
    "gu": "Gujarati",
    "ta": "Tamil",
    "te": "Telugu",
    "kn": "Kannada",
    "bn": "Bengali",
}

# In-memory cache across warm Lambda invocations: (lang, source_text) -> translated_text
_CACHE: Dict[tuple[str, str], str] = {}


class TranslateReq(BaseModel):
    targetLang: str = Field(..., min_length=2, max_length=5)
    texts: List[str] = Field(..., min_length=1, max_length=150)


class TranslateRes(BaseModel):
    targetLang: str
    translations: List[str]
    provider: str


@router.post("", response_model=TranslateRes)
def translate_texts(body: TranslateReq) -> TranslateRes:
    target = body.targetLang.strip().lower()
    if target not in SUPPORTED_LANGUAGES:
        raise HTTPException(status_code=400, detail=f"Unsupported language: {target}")

    if target == "en":
        return TranslateRes(targetLang="en", translations=body.texts, provider="passthrough")

    region = os.getenv("AWS_REGION", "ap-south-1")
    client = None
    results: List[str] = []
    provider = "amazon_translate"

    for raw in body.texts:
        text = raw.strip()
        if not text:
            results.append(raw)
            continue

        cached = _CACHE.get((target, text))
        if cached is not None:
            results.append(cached)
            continue

        if client is None:
            client = boto3.client("translate", region_name=region)

        try:
            resp = client.translate_text(
                Text=text[:5000],
                SourceLanguageCode="en",
                TargetLanguageCode=target,
            )
            translated = resp.get("TranslatedText") or text
            _CACHE[(target, text)] = translated
            results.append(translated)
        except (ClientError, BotoCoreError) as exc:
            logger.warning("Amazon Translate failed (%s); returning original text.", exc)
            provider = "fallback"
            results.append(raw)

    return TranslateRes(targetLang=target, translations=results, provider=provider)
