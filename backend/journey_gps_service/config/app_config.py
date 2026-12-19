import os
from dataclasses import dataclass
from pathlib import Path
from dotenv import load_dotenv

_BACKEND_DIR = Path(__file__).resolve().parents[2]
load_dotenv(_BACKEND_DIR / ".env", override=True)


@dataclass(frozen=True)
class AppConfig:
    app_env: str = os.getenv("APP_ENV", "local")
    aws_region: str = os.getenv("AWS_REGION", "ap-south-1")
    dynamodb_trips_table: str = os.getenv("DYNAMODB_TRIPS_TABLE", "")
    local_mode: bool = (
        os.getenv("LOCAL_MODE", "").lower() in ("1", "true", "yes")
        or not os.getenv("DYNAMODB_TRIPS_TABLE", "")
    )
    local_trips_file: str = os.getenv(
        "LOCAL_TRIPS_FILE", str(_BACKEND_DIR / ".local_trips.json")
    )
    cors_origins: tuple[str, ...] = tuple(
        o.strip()
        for o in os.getenv(
            "CORS_ORIGINS", "http://localhost:3000,http://127.0.0.1:3000"
        ).split(",")
        if o.strip()
    )
    gps_stale_threshold_mins: int = int(os.getenv("GPS_STALE_THRESHOLD_MINS", "10"))
    dead_reckoning_early_mins: int = int(os.getenv("DEAD_RECKONING_EARLY_MINS", "10"))
    alarm_escalation_seconds: int = int(os.getenv("ALARM_ESCALATION_SECONDS", "120"))
    gps_poor_accuracy_m: float = float(os.getenv("GPS_POOR_ACCURACY_M", "500"))
    sns_emergency_topic_arn: str = os.getenv("SNS_EMERGENCY_TOPIC_ARN", "")


def get_config() -> AppConfig:
    return AppConfig(
        app_env=os.getenv("APP_ENV", "local"),
        aws_region=os.getenv("AWS_REGION", "ap-south-1"),
        dynamodb_trips_table=os.getenv("DYNAMODB_TRIPS_TABLE", ""),
        local_mode=(
            os.getenv("LOCAL_MODE", "").lower() in ("1", "true", "yes")
            or not os.getenv("DYNAMODB_TRIPS_TABLE", "")
        ),
        local_trips_file=os.getenv(
            "LOCAL_TRIPS_FILE", str(_BACKEND_DIR / ".local_trips.json")
        ),
        cors_origins=tuple(
            o.strip()
            for o in os.getenv(
                "CORS_ORIGINS", "http://localhost:3000,http://127.0.0.1:3000"
            ).split(",")
            if o.strip()
        ),
        gps_stale_threshold_mins=int(os.getenv("GPS_STALE_THRESHOLD_MINS", "10")),
        dead_reckoning_early_mins=int(os.getenv("DEAD_RECKONING_EARLY_MINS", "10")),
        alarm_escalation_seconds=int(os.getenv("ALARM_ESCALATION_SECONDS", "120")),
        gps_poor_accuracy_m=float(os.getenv("GPS_POOR_ACCURACY_M", "500")),
        sns_emergency_topic_arn=os.getenv("SNS_EMERGENCY_TOPIC_ARN", ""),
    )
