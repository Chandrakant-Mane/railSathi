from typing import Any, List, Optional

import boto3
from boto3.dynamodb.conditions import Key

from tdr_alert_service.config.app_config import AppConfig
from tdr_alert_service.entity.alert_entity import AlertEntity
from tdr_alert_service.repository.interfaces.i_alert_repository import IAlertRepository


class DynamoAlertRepository(IAlertRepository):
    """DynamoDB implementation of IAlertRepository backed by AlertsTable."""

    def __init__(self, config: AppConfig, table: Optional[Any] = None) -> None:
        if table is not None:
            self._table = table
        else:
            dynamodb = boto3.resource("dynamodb", region_name=config.aws_region)
            self._table = dynamodb.Table(config.dynamodb_alerts_table)

    def save_alert(self, alert: AlertEntity) -> AlertEntity:
        """Insert or overwrite an alert item in AlertsTable."""
        self._table.put_item(Item=alert.to_dynamo_item())
        return alert

    def get_alert(self, user_id: str, alert_id: str) -> Optional[AlertEntity]:
        """Retrieve an alert by PK (userId) and SK (alertId)."""
        resp = self._table.get_item(Key={"userId": user_id, "alertId": alert_id})
        item = resp.get("Item")
        if not item:
            return None
        return AlertEntity.from_dynamo_item(item)

    def list_alerts(self, user_id: str) -> List[AlertEntity]:
        """Query all alerts belonging to a userId."""
        resp = self._table.query(KeyConditionExpression=Key("userId").eq(user_id))
        items = resp.get("Items", [])
        return [AlertEntity.from_dynamo_item(item) for item in items]

    def mark_alerts_read(self, user_id: str, alert_ids: List[str]) -> List[AlertEntity]:
        """Mark specified alerts as read=True in AlertsTable."""
        updated: List[AlertEntity] = []
        for aid in alert_ids:
            existing = self.get_alert(user_id, aid)
            if existing:
                existing.read = True
                self.save_alert(existing)
                updated.append(existing)
        return updated
