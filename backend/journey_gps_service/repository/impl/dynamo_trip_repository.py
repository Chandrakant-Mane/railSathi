import json
from decimal import Decimal
from typing import Any, List, Optional
import boto3
from boto3.dynamodb.conditions import Key

from journey_gps_service.entity.trip_entity import TripEntity
from journey_gps_service.repository.interfaces.i_trip_repository import ITripRepository


def _to_dynamo_item(entity: TripEntity) -> dict[str, Any]:
    """Convert Pydantic floats to Decimal so boto3 DynamoDB accepts the item."""
    return json.loads(entity.model_dump_json(), parse_float=Decimal)


def _from_dynamo_value(value: Any) -> Any:
    if isinstance(value, Decimal):
        return int(value) if value % 1 == 0 else float(value)
    if isinstance(value, dict):
        return {k: _from_dynamo_value(v) for k, v in value.items()}
    if isinstance(value, list):
        return [_from_dynamo_value(v) for v in value]
    return value


class DynamoTripRepository(ITripRepository):
    """Amazon DynamoDB repository for TripsTable (PK: userId, SK: tripId)."""

    def __init__(self, table_name: str, region_name: str) -> None:
        dynamodb = boto3.resource("dynamodb", region_name=region_name)
        self._table = dynamodb.Table(table_name)

    def save(self, entity: TripEntity) -> TripEntity:
        self._table.put_item(Item=_to_dynamo_item(entity))
        return entity

    def find_by_user(self, user_id: str) -> List[TripEntity]:
        resp = self._table.query(KeyConditionExpression=Key("userId").eq(user_id))
        return [TripEntity(**_from_dynamo_value(item)) for item in resp.get("Items", [])]

    def find_by_id(self, user_id: str, trip_id: str) -> Optional[TripEntity]:
        resp = self._table.get_item(Key={"userId": user_id, "tripId": trip_id})
        item = resp.get("Item")
        return TripEntity(**_from_dynamo_value(item)) if item else None

    def delete(self, user_id: str, trip_id: str) -> None:
        self._table.delete_item(Key={"userId": user_id, "tripId": trip_id})
