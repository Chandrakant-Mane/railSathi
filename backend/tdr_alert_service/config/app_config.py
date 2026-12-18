import os
from dataclasses import dataclass


@dataclass(frozen=True)
class AppConfig:
    """Configuration for TDR & Alert Service (LLD 5) loaded from environment variables."""

    aws_region: str
    dynamodb_alerts_table: str
    tdr_window_hours: int
    timezone_name: str
    sns_alerts_topic_arn: str
    irctc_tdr_portal_url: str

    @classmethod
    def from_env(cls) -> "AppConfig":
        """Load configuration from OS environment without hardcoded secrets or ARNs."""
        return cls(
            aws_region=os.getenv("AWS_REGION", "ap-south-1"),
            dynamodb_alerts_table=os.getenv("DYNAMODB_ALERTS_TABLE", "AlertsTable"),
            tdr_window_hours=int(os.getenv("TDR_WINDOW_HOURS", "3")),
            timezone_name=os.getenv("TIMEZONE", "Asia/Kolkata"),
            sns_alerts_topic_arn=os.getenv("SNS_ALERTS_TOPIC_ARN", ""),
            irctc_tdr_portal_url=os.getenv(
                "IRCTC_TDR_PORTAL_URL",
                "https://www.irctc.co.in/nget/train-search",
            ),
        )
