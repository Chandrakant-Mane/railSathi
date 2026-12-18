import json
import logging
from datetime import date, datetime, time, timedelta
from typing import List
from zoneinfo import ZoneInfo

import boto3
from botocore.exceptions import BotoCoreError, ClientError

from pass_vault_service.config.aws_config import AWSConfig
from pass_vault_service.entity.pass_entity import PassEntity

logger = logging.getLogger("pass_vault_service.scheduler")
IST = ZoneInfo("Asia/Kolkata")


def remind_days_from_option(remind_option: str) -> List[int]:
    """Map UI remindOption ('3 days', '1 day', 'Morning-of') to day offsets."""
    normalized = (remind_option or "").strip().lower()
    if normalized.startswith("3"):
        return [3, 1, 0]
    if normalized.startswith("1"):
        return [1, 0]
    if "morning" in normalized or normalized == "0":
        return [0]
    return [3, 1, 0]


class SchedulerHelper:
    """Manages EventBridge Scheduler rules targeting SNS (or local simulation in LOCAL_MODE)."""

    def __init__(self, config: AWSConfig) -> None:
        self._config = config
        self._scheduler = None
        if (
            not config.local_mode
            and config.sns_topic_arn
            and config.eventbridge_role_arn
        ):
            self._scheduler = boto3.client("scheduler", region_name=config.aws_region)

    def _parse_reminder_time(self) -> time:
        parts = self._config.reminder_hour_ist.split(":")
        hour = int(parts[0])
        minute = int(parts[1]) if len(parts) > 1 else 0
        return time(hour=hour, minute=minute)

    def delete_schedules(self, schedule_names: List[str]) -> None:
        """Delete existing EventBridge schedules so no ghost reminders fire."""
        if not schedule_names:
            return
        if self._scheduler is None:
            logger.info("[LOCAL] Cleared %d simulated reminder schedule(s).", len(schedule_names))
            return

        for name in schedule_names:
            sched_name = name.rsplit("/", 1)[-1]
            try:
                self._scheduler.delete_schedule(Name=sched_name)
            except ClientError as exc:
                code = exc.response.get("Error", {}).get("Code", "")
                if code != "ResourceNotFoundException":
                    logger.warning("Failed deleting schedule %s: %s", sched_name, exc)
            except BotoCoreError as exc:
                logger.warning("EventBridge delete error for %s: %s", sched_name, exc)

    def sync_reminders(
        self,
        entity: PassEntity,
        now_ist: datetime | None = None,
    ) -> List[str]:
        """Delete old schedules and create IST EventBridge reminders for active passes."""
        self.delete_schedules(entity.scheduleArns)

        current_ist = now_ist or datetime.now(IST)
        expiry_date = date.fromisoformat(entity.validUntil)
        if expiry_date < current_ist.date():
            logger.info("Pass %s is already expired (%s); skipping reminders.", entity.passId, entity.validUntil)
            return []

        fire_time = self._parse_reminder_time()
        offsets = remind_days_from_option(entity.remindOption)
        created_schedules: List[str] = []

        for offset in offsets:
            target_date = expiry_date - timedelta(days=offset)
            fire_dt = datetime.combine(target_date, fire_time, tzinfo=IST)
            if fire_dt <= current_ist:
                continue

            sched_name = f"railsathi-pass-{entity.passId}-d{offset}"[:64]
            if offset == 0:
                when_label = "TODAY"
            elif offset == 1:
                when_label = "TOMORROW"
            else:
                when_label = f"in {offset} days"

            email_message = (
                "RailSathi Pass Expiry Reminder\n\n"
                f"Your railway pass ({entity.fromStation} <-> {entity.toStation}) "
                f"expires {when_label} (Valid Until: {entity.validUntil}).\n"
                f"Pass ID: {entity.passId}\n\n"
                "Please renew your pass in RailSathi Pass Vault before expiry to avoid travel disruption."
            )

            if self._scheduler is None:
                created_schedules.append(f"local-sched:{sched_name}@{fire_dt.isoformat()}")
                continue

            try:
                resp = self._scheduler.create_schedule(
                    Name=sched_name,
                    ScheduleExpression=f"at({fire_dt.strftime('%Y-%m-%dT%H:%M:%S')})",
                    ScheduleExpressionTimezone="Asia/Kolkata",
                    FlexibleTimeWindow={"Mode": "OFF"},
                    ActionAfterCompletion="DELETE",
                    Target={
                        "Arn": self._config.sns_topic_arn,
                        "RoleArn": self._config.eventbridge_role_arn,
                        "Input": email_message,
                    },
                )
                created_schedules.append(resp.get("ScheduleArn", sched_name))
            except (ClientError, BotoCoreError) as exc:
                # PASS-05: log cleanly and continue without crashing user save
                logger.warning(
                    "Could not schedule SNS/EventBridge reminder %s (sandbox/config): %s",
                    sched_name,
                    exc,
                )

        return created_schedules
