import os
from dataclasses import dataclass
from pathlib import Path
from dotenv import load_dotenv

# Load .env from backend/ if present (for local development)
_BACKEND_DIR = Path(__file__).resolve().parents[2]
load_dotenv(_BACKEND_DIR / ".env", override=True)


@dataclass(frozen=True)
class AppConfig:
    """Centralized configuration for OCR Extraction Service (no hardcoded secrets)."""

    app_env: str = os.getenv("APP_ENV", "local")
    aws_region: str = os.getenv("AWS_REGION", "ap-south-1")
    s3_bucket_name: str = os.getenv("S3_BUCKET_NAME", "")
    presign_expiry_seconds: int = int(os.getenv("PRESIGN_EXPIRY_SECONDS", "300"))
    max_file_size_bytes: int = int(os.getenv("MAX_FILE_SIZE_BYTES", "5242880"))
    allowed_mime_types: tuple[str, ...] = tuple(
        m.strip()
        for m in os.getenv(
            "ALLOWED_MIME_TYPES",
            "image/jpeg,image/png,image/webp,application/pdf",
        ).split(",")
        if m.strip()
    )

    # Local storage fallback when S3_BUCKET_NAME is not configured
    local_mode: bool = (
        os.getenv("LOCAL_MODE", "").lower() in ("1", "true", "yes")
        or not os.getenv("S3_BUCKET_NAME", "")
    )
    local_upload_dir: str = os.getenv(
        "LOCAL_UPLOAD_DIR", str(_BACKEND_DIR / ".local_uploads")
    )
    local_base_url: str = os.getenv("LOCAL_BASE_URL", "http://localhost:8000")

    # Vision AI settings: Bedrock primary, Gemini fallback
    bedrock_enabled: bool = os.getenv("BEDROCK_ENABLED", "true").lower() in (
        "1",
        "true",
        "yes",
    )
    bedrock_model_id: str = os.getenv(
        "BEDROCK_MODEL_ID", "anthropic.claude-3-5-sonnet-20241022-v2:0"
    )
    vision_timeout_seconds: int = int(os.getenv("VISION_TIMEOUT_SECONDS", "10"))

    gemini_model_id: str = os.getenv("GEMINI_MODEL_ID", "gemini-3.5-flash-lite")
    gemini_api_key: str = os.getenv("GEMINI_API_KEY", "")
    gemini_api_key_param: str = os.getenv(
        "GEMINI_API_KEY_PARAM", "/railsathi/gemini-api-key"
    )

    cors_origins: tuple[str, ...] = tuple(
        o.strip()
        for o in os.getenv(
            "CORS_ORIGINS", "http://localhost:3000,http://127.0.0.1:3000"
        ).split(",")
        if o.strip()
    )


def get_config() -> AppConfig:
    """Return fresh AppConfig reading current environment variables."""
    return AppConfig(
        app_env=os.getenv("APP_ENV", "local"),
        aws_region=os.getenv("AWS_REGION", "ap-south-1"),
        s3_bucket_name=os.getenv("S3_BUCKET_NAME", ""),
        presign_expiry_seconds=int(os.getenv("PRESIGN_EXPIRY_SECONDS", "300")),
        max_file_size_bytes=int(os.getenv("MAX_FILE_SIZE_BYTES", "5242880")),
        allowed_mime_types=tuple(
            m.strip()
            for m in os.getenv(
                "ALLOWED_MIME_TYPES",
                "image/jpeg,image/png,image/webp,application/pdf",
            ).split(",")
            if m.strip()
        ),
        local_mode=(
            os.getenv("LOCAL_MODE", "").lower() in ("1", "true", "yes")
            or not os.getenv("S3_BUCKET_NAME", "")
        ),
        local_upload_dir=os.getenv(
            "LOCAL_UPLOAD_DIR", str(_BACKEND_DIR / ".local_uploads")
        ),
        local_base_url=os.getenv("LOCAL_BASE_URL", "http://localhost:8000"),
        bedrock_enabled=os.getenv("BEDROCK_ENABLED", "true").lower()
        in ("1", "true", "yes"),
        bedrock_model_id=os.getenv(
            "BEDROCK_MODEL_ID", "anthropic.claude-3-5-sonnet-20241022-v2:0"
        ),
        vision_timeout_seconds=int(os.getenv("VISION_TIMEOUT_SECONDS", "10")),
        gemini_model_id=os.getenv("GEMINI_MODEL_ID", "gemini-3.5-flash-lite"),
        gemini_api_key=os.getenv("GEMINI_API_KEY", ""),
        gemini_api_key_param=os.getenv(
            "GEMINI_API_KEY_PARAM", "/railsathi/gemini-api-key"
        ),
        cors_origins=tuple(
            o.strip()
            for o in os.getenv(
                "CORS_ORIGINS", "http://localhost:3000,http://127.0.0.1:3000"
            ).split(",")
            if o.strip()
        ),
    )
