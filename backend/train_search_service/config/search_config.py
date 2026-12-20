"""Externalized configuration for Train Search Microservice."""

from __future__ import annotations

import os
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path

from dotenv import load_dotenv

_SERVICE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(_SERVICE_DIR / ".env")
load_dotenv(_SERVICE_DIR.parent / "railradar_service" / ".env")
load_dotenv()


def _get_int(name: str, default: int) -> int:
    raw = os.getenv(name)
    return int(raw) if raw and raw.strip() else default


def _get_float(name: str, default: float) -> float:
    raw = os.getenv(name)
    return float(raw) if raw and raw.strip() else default


@dataclass(frozen=True)
class SearchConfig:
    railradar_base_url: str
    railradar_api_key_param: str
    railradar_timeout_sec: float
    railradar_max_retries: int
    cache_backend: str
    dynamodb_search_cache_table: str
    aws_region: str
    station_cache_ttl_seconds: int
    schedule_cache_ttl_seconds: int
    live_cache_ttl_seconds: int
    app_timezone: str
    cors_origins: tuple[str, ...] = ()
    _direct_api_key: str = ""

    @lru_cache(maxsize=1)
    def resolve_api_key(self) -> str:
        if self._direct_api_key:
            return self._direct_api_key
        if self.railradar_api_key_param:
            import boto3
            from botocore.exceptions import BotoCoreError, ClientError

            try:
                ssm = boto3.client("ssm", region_name=self.aws_region)
                resp = ssm.get_parameter(
                    Name=self.railradar_api_key_param, WithDecryption=True
                )
                return resp["Parameter"]["Value"]
            except (BotoCoreError, ClientError) as exc:
                raise RuntimeError(f"Failed to load SSM API key: {exc}") from exc
        raise RuntimeError("RAILRADAR_API_KEY is not configured.")


@lru_cache(maxsize=1)
def get_search_config() -> SearchConfig:
    cors_raw = os.getenv(
        "CORS_ORIGINS", "http://localhost:3000,http://127.0.0.1:3000"
    )
    return SearchConfig(
        railradar_base_url=os.getenv(
            "RAILRADAR_BASE_URL", "https://api.railradar.in"
        ).rstrip("/"),
        railradar_api_key_param=os.getenv(
            "RAILRADAR_API_KEY_PARAM", "/railsaathi/prod/railradar-api-key"
        ),
        railradar_timeout_sec=_get_float("SEARCH_TIMEOUT_SEC", 6.0),
        railradar_max_retries=_get_int("SEARCH_MAX_RETRIES", 1),
        cache_backend=os.getenv("SEARCH_CACHE_BACKEND", "memory").lower(),
        dynamodb_search_cache_table=os.getenv(
            "DYNAMODB_SEARCH_CACHE_TABLE", "RailCacheTable"
        ),
        aws_region=os.getenv("AWS_REGION", "ap-south-1"),
        station_cache_ttl_seconds=_get_int("STATION_CACHE_TTL_SECONDS", 86400),
        schedule_cache_ttl_seconds=_get_int("SCHEDULE_CACHE_TTL_SECONDS", 1800),
        live_cache_ttl_seconds=_get_int("SEARCH_LIVE_CACHE_TTL_SECONDS", 30),
        app_timezone=os.getenv("APP_TIMEZONE", "Asia/Kolkata"),
        cors_origins=tuple(o.strip() for o in cors_raw.split(",") if o.strip()),
        _direct_api_key=os.getenv("RAILRADAR_API_KEY", "").strip(),
    )
