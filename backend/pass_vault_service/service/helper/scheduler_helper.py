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
    """Map UI remindOption (single or comma-separated) to unique sorted day offsets."""
    tokens = [t.strip().lower() for t in (remind_option or "").split(",") if t.strip()]
    if not tokens:
        return [3, 1, 0]

    offsets: List[int] = []
    for tok in tokens:
        if tok.startswith("3") and 3 not in offsets:
            offsets.append(3)
        elif tok.startswith("1") and 1 not in offsets:
            offsets.append(1)
        elif ("morning" in tok or tok == "0") and 0 not in offsets:
            offsets.append(0)
    return sorted(offsets, reverse=True) if offsets else [3, 1, 0]


class SchedulerHelper:
    """Manages EventBridge Scheduler rules targeting Dispatcher Lambda / SNS."""

    def __init__(self, config: AWSConfig) -> None:
        self._config = config
        self._scheduler = None
        self._sns = None
        if (
            not config.local_mode
            and config.sns_topic_arn
            and config.eventbridge_role_arn
        ):
            self._scheduler = boto3.client("scheduler", region_name=config.aws_region)
            self._sns = boto3.client("sns", region_name=config.aws_region)

    def ensure_email_subscription(self, user_id: str, user_email: str | None) -> None:
        """Auto-subscribe the logged-in user's email with a userId FilterPolicy on SNS."""
        email = (user_email or "").strip().lower()
        if not email or self._sns is None or not self._config.sns_topic_arn:
            return
        try:
            paginator = self._sns.get_paginator("list_subscriptions_by_topic")
            for page in paginator.paginate(TopicArn=self._config.sns_topic_arn):
                for sub in page.get("Subscriptions", []):
                    if (sub.get("Protocol") == "email" and (sub.get("Endpoint") or "").lower() == email):
                        sub_arn = sub.get("SubscriptionArn", "")
                        if sub_arn.startswith("arn:aws:sns:"):
                            self._sns.set_subscription_attributes(
                                SubscriptionArn=sub_arn,
                                AttributeName="FilterPolicy",
                                AttributeValue=json.dumps({"userId": [user_id]}),
                            )
                        return

            self._sns.subscribe(
                TopicArn=self._config.sns_topic_arn,
                Protocol="email",
                Endpoint=email,
                Attributes={"FilterPolicy": json.dumps({"userId": [user_id]})},
            )
            logger.info("Subscribed %s to SNS topic with userId filter=%s", email, user_id)
        except (ClientError, BotoCoreError) as exc:
            logger.warning("Could not auto-subscribe %s to SNS: %s", email, exc)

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
        user_email: str | None = None,
    ) -> List[str]:
        """Delete old schedules and create IST EventBridge reminders for active passes."""
        self.delete_schedules(entity.scheduleArns)
        self.ensure_email_subscription(entity.userId, user_email)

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
                if target_date == current_ist.date():
                    # Same-day reminder saved after REMINDER_HOUR_IST: fire 1 min from now
                    fire_dt = current_ist + timedelta(minutes=1)
                else:
                    continue

            sched_name = f"railsathi-pass-{entity.passId}-d{offset}"[:64]
            if offset == 0:
                when_label = "TODAY"
            elif offset == 1:
                when_label = "TOMORROW"
            else:
                when_label = f"in {offset} days"

            email_message = (
                "Railway Pass Expiry Reminder\n"
                "----------------------------\n"
                f"Route      : {entity.fromStation} <-> {entity.toStation}\n"
                f"Pass Type  : {entity.passType}\n"
                f"Expires    : {when_label} ({entity.validUntil})\n"
                f"Pass ID    : {entity.passId}\n\n"
                "Please renew your pass before expiry to avoid any travel disruption."
            )

            if self._scheduler is None:
                created_schedules.append(f"local-sched:{sched_name}@{fire_dt.isoformat()}")
                continue

            try:
                target_arn = self._config.dispatcher_lambda_arn or self._config.sns_topic_arn
                target_input = (
                    json.dumps(
                        {
                            "userId": entity.userId,
                            "userEmail": user_email or "",
                            "passId": entity.passId,
                            "route": f"{entity.fromStation} <-> {entity.toStation}",
                            "daysLeft": offset,
                            "validUntil": entity.validUntil,
                            "subject": "RailSathi Pass Expiry Reminder",
                            "message": email_message,
                        }
                    )
                    if self._config.dispatcher_lambda_arn
                    else email_message
                )
                resp = self._scheduler.create_schedule(
                    Name=sched_name,
                    ScheduleExpression=f"at({fire_dt.strftime('%Y-%m-%dT%H:%M:%S')})",
                    ScheduleExpressionTimezone="Asia/Kolkata",
                    FlexibleTimeWindow={"Mode": "OFF"},
                    ActionAfterCompletion="DELETE",
                    Target={
                        "Arn": target_arn,
                        "RoleArn": self._config.eventbridge_role_arn,
                        "Input": target_input,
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
