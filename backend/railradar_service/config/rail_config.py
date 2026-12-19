"""Externalized configuration for RailRadar & Availability Service (LLD 4)."""

from __future__ import annotations

import os
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path

from dotenv import load_dotenv

# Load local .env if present (no-op in AWS Lambda where env vars are injected)
_SERVICE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(_SERVICE_DIR / ".env")
load_dotenv()


def _get_int(name: str, default: int) -> int:
    raw = os.getenv(name)
    if raw is None or raw.strip() == "":
        return default
    return int(raw)


def _get_float(name: str, default: float) -> float:
    raw = os.getenv(name)
    if raw is None or raw.strip() == "":
        return default
    return float(raw)


@dataclass(frozen=True)
class RailConfig:
    railradar_base_url: str
    railradar_api_key_param: str
    railradar_timeout_sec: float
    railradar_max_retries: int
    cache_backend: str
    dynamodb_rail_cache_table: str
    aws_region: str
    cache_ttl_seconds: int
    route_cache_ttl_seconds: int
    station_cache_ttl_seconds: int
    speed_sample_ttl_seconds: int
    speed_min_delta_seconds: float
    speed_max_kmh: float
    demo_override_ttl_seconds: int
    trip_cache_ttl_seconds: int
    default_single_leg_buffer_min: int
    leg2_poll_window_minutes: int
    safe_margin_min: int
    moderate_extra_margin_min: int
    critical_margin_min: int
    walk_buffer_solo_min: int
    walk_buffer_standard_min: int
    walk_buffer_family_min: int
    app_timezone: str
    cors_origins: tuple[str, ...] = ()
    _direct_api_key: str = ""

    @lru_cache(maxsize=1)
    def resolve_api_key(self) -> str:
        """Resolve RailRadar API key from env first, then AWS SSM Parameter Store."""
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
                raise RuntimeError(
                    f"Unable to resolve RailRadar API key from env or SSM ({self.railradar_api_key_param}): {exc}"
                ) from exc

        raise RuntimeError(
            "RAILRADAR_API_KEY is not configured in environment or SSM Parameter Store."
        )


@lru_cache(maxsize=1)
def get_rail_config() -> RailConfig:
    cors_raw = os.getenv(
        "CORS_ORIGINS", "http://localhost:3000,http://127.0.0.1:3000"
    )
    cors_origins = tuple(o.strip() for o in cors_raw.split(",") if o.strip())
    return RailConfig(
        railradar_base_url=os.getenv(
            "RAILRADAR_BASE_URL", "https://api.railradar.in"
        ).rstrip("/"),
        railradar_api_key_param=os.getenv(
            "RAILRADAR_API_KEY_PARAM", "/railsaathi/prod/railradar-api-key"
        ),
        railradar_timeout_sec=_get_float("RAILRADAR_TIMEOUT_SEC", 5.0),
        railradar_max_retries=_get_int("RAILRADAR_MAX_RETRIES", 1),
        cache_backend=os.getenv(
            "CACHE_BACKEND",
            "memory" if os.getenv("LOCAL_MODE", "").strip().lower() == "true" else "dynamodb",
        ).lower(),
        dynamodb_rail_cache_table=os.getenv(
            "DYNAMODB_RAIL_CACHE_TABLE", "RailCacheTable"
        ),
        aws_region=os.getenv("AWS_REGION", "ap-south-1"),
        # Short TTL for live train telemetry so map position updates frequently
        cache_ttl_seconds=_get_int("CACHE_TTL_SECONDS", 30),
        route_cache_ttl_seconds=_get_int("ROUTE_CACHE_TTL_SECONDS", 86400),
        station_cache_ttl_seconds=_get_int("STATION_CACHE_TTL_SECONDS", 86400),
        speed_sample_ttl_seconds=_get_int("SPEED_SAMPLE_TTL_SECONDS", 1800),
        speed_min_delta_seconds=_get_float("SPEED_MIN_DELTA_SECONDS", 10.0),
        speed_max_kmh=_get_float("SPEED_MAX_KMH", 160.0),
        demo_override_ttl_seconds=_get_int("DEMO_OVERRIDE_TTL_SECONDS", 3600),
        trip_cache_ttl_seconds=_get_int("TRIP_CACHE_TTL_SECONDS", 86400),
        default_single_leg_buffer_min=_get_int("DEFAULT_SINGLE_LEG_BUFFER_MIN", 40),
        leg2_poll_window_minutes=_get_int("LEG2_POLL_WINDOW_MINUTES", 60),
        safe_margin_min=_get_int("SAFE_MARGIN_MIN", 15),
        moderate_extra_margin_min=_get_int("MODERATE_EXTRA_MARGIN_MIN", 10),
        critical_margin_min=_get_int("CRITICAL_MARGIN_MIN", 5),
        walk_buffer_solo_min=_get_int("WALK_BUFFER_SOLO_MIN", 4),
        walk_buffer_standard_min=_get_int("WALK_BUFFER_STANDARD_MIN", 8),
        walk_buffer_family_min=_get_int("WALK_BUFFER_FAMILY_MIN", 15),
        app_timezone=os.getenv("APP_TIMEZONE", "Asia/Kolkata"),
        cors_origins=cors_origins,
        _direct_api_key=os.getenv("RAILRADAR_API_KEY", "").strip(),
    )
