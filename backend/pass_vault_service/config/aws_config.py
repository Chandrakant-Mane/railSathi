import os
from dataclasses import dataclass
from pathlib import Path
from dotenv import load_dotenv

_BACKEND_DIR = Path(__file__).resolve().parents[2]
load_dotenv(_BACKEND_DIR / ".env", override=True)


@dataclass(frozen=True)
class AWSConfig:
    """Configuration for Pass Vault & Reminder Service (no hardcoded secrets)."""

    app_env: str = os.getenv("APP_ENV", "local")
    aws_region: str = os.getenv("AWS_REGION", "ap-south-1")
    dynamodb_passes_table: str = os.getenv("DYNAMODB_PASSES_TABLE", "")
    sns_topic_arn: str = os.getenv("SNS_TOPIC_ARN", "")
    eventbridge_role_arn: str = os.getenv("EVENTBRIDGE_ROLE_ARN", "")
    dispatcher_lambda_arn: str = os.getenv("DISPATCHER_LAMBDA_ARN", "")
    reminder_hour_ist: str = os.getenv("REMINDER_HOUR_IST", "08:00")
    local_mode: bool = (
        os.getenv("LOCAL_MODE", "").lower() in ("1", "true", "yes")
        or not os.getenv("DYNAMODB_PASSES_TABLE", "")
    )
    local_passes_file: str = os.getenv(
        "LOCAL_PASSES_FILE", str(_BACKEND_DIR / ".local_passes.json")
    )
    cors_origins: tuple[str, ...] = tuple(
        o.strip()
        for o in os.getenv(
            "CORS_ORIGINS", "http://localhost:3000,http://127.0.0.1:3000"
        ).split(",")
        if o.strip()
    )


def get_config() -> AWSConfig:
    """Return fresh AWSConfig reading current environment variables."""
    return AWSConfig(
        app_env=os.getenv("APP_ENV", "local"),
        aws_region=os.getenv("AWS_REGION", "ap-south-1"),
        dynamodb_passes_table=os.getenv("DYNAMODB_PASSES_TABLE", ""),
        sns_topic_arn=os.getenv("SNS_TOPIC_ARN", ""),
        eventbridge_role_arn=os.getenv("EVENTBRIDGE_ROLE_ARN", ""),
        dispatcher_lambda_arn=os.getenv("DISPATCHER_LAMBDA_ARN", ""),
        reminder_hour_ist=os.getenv("REMINDER_HOUR_IST", "08:00"),
        local_mode=(
            os.getenv("LOCAL_MODE", "").lower() in ("1", "true", "yes")
            or not os.getenv("DYNAMODB_PASSES_TABLE", "")
        ),
        local_passes_file=os.getenv(
            "LOCAL_PASSES_FILE", str(_BACKEND_DIR / ".local_passes.json")
        ),
        cors_origins=tuple(
            o.strip()
            for o in os.getenv(
                "CORS_ORIGINS", "http://localhost:3000,http://127.0.0.1:3000"
            ).split(",")
            if o.strip()
        ),
    )
