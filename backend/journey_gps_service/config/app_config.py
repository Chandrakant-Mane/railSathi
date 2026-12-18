import os
from dataclasses import dataclass


@dataclass(frozen=True)
class AppConfig:
    """Configuration for Journey & GPS Tracking Service loaded from environment variables."""

    aws_region: str
    dynamodb_trips_table: str
    gps_stale_threshold_mins: int
    dead_reckoning_early_mins: int
    alarm_escalation_seconds: int
    gps_poor_accuracy_m: float
    sns_emergency_topic_arn: str

    @classmethod
    def from_env(cls) -> "AppConfig":
        """Load configuration from OS environment without hardcoded secrets or ARNs."""
        return cls(
            aws_region=os.getenv("AWS_REGION", "ap-south-1"),
            dynamodb_trips_table=os.getenv("DYNAMODB_TRIPS_TABLE", "TripsTable"),
            gps_stale_threshold_mins=int(os.getenv("GPS_STALE_THRESHOLD_MINS", "10")),
            dead_reckoning_early_mins=int(os.getenv("DEAD_RECKONING_EARLY_MINS", "10")),
            alarm_escalation_seconds=int(os.getenv("ALARM_ESCALATION_SECONDS", "120")),
            gps_poor_accuracy_m=float(os.getenv("GPS_POOR_ACCURACY_M", "500")),
            sns_emergency_topic_arn=os.getenv("SNS_EMERGENCY_TOPIC_ARN", ""),
        )
