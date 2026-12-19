import json
import logging
import os
import boto3
from botocore.exceptions import BotoCoreError, ClientError

logger = logging.getLogger("pass_vault_service.dispatcher")


def handler(event: dict, _context: object) -> dict:
    """EventBridge Scheduler target: publish per-user Pass Expiry email via SNS FilterPolicy."""
    topic_arn = os.getenv("SNS_TOPIC_ARN", "").strip()
    region = os.getenv("AWS_REGION", "ap-south-1")
    if not topic_arn:
        logger.warning("SNS_TOPIC_ARN not configured; skipping reminder dispatch.")
        return {"published": False, "reason": "missing_topic_arn"}

    user_id = str(event.get("userId") or "").strip()
    subject = str(event.get("subject") or "RailSathi Pass Expiry Reminder")[:100]
    message = str(event.get("message") or "").strip()
    if not message:
        route = event.get("route", "Railway Pass")
        valid_until = event.get("validUntil", "")
        message = (
            "RailSathi Pass Expiry Reminder\n\n"
            f"Your railway pass ({route}) expires on {valid_until}.\n"
            "Please renew your pass in RailSathi Pass Vault before expiry."
        )

    sns = boto3.client("sns", region_name=region)
    kwargs: dict = {
        "TopicArn": topic_arn,
        "Subject": subject,
        "Message": message,
    }
    if user_id:
        kwargs["MessageAttributes"] = {
            "userId": {"DataType": "String", "StringValue": user_id}
        }

    try:
        resp = sns.publish(**kwargs)
        logger.info("Published pass reminder for userId=%s messageId=%s", user_id, resp.get("MessageId"))
        return {"published": True, "messageId": resp.get("MessageId")}
    except (ClientError, BotoCoreError) as exc:
        logger.error("Failed publishing SNS reminder: %s", exc)
        return {"published": False, "error": str(exc)}
