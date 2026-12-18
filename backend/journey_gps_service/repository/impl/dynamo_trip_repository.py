from typing import List, Optional
import boto3
from boto3.dynamodb.conditions import Key

from journey_gps_service.entity.trip_entity import TripEntity
from journey_gps_service.repository.interfaces.i_trip_repository import ITripRepository


class DynamoTripRepository(ITripRepository):
    """Amazon DynamoDB repository for TripsTable (PK: userId, SK: tripId)."""

    def __init__(self, table_name: str, region_name: str) -> None:
        dynamodb = boto3.resource("dynamodb", region_name=region_name)
        self._table = dynamodb.Table(table_name)

    def save(self, entity: TripEntity) -> TripEntity:
        self._table.put_item(Item=entity.model_dump())
        return entity

    def find_by_user(self, user_id: str) -> List[TripEntity]:
        resp = self._table.query(KeyConditionExpression=Key("userId").eq(user_id))
        return [TripEntity(**item) for item in resp.get("Items", [])]

    def find_by_id(self, user_id: str, trip_id: str) -> Optional[TripEntity]:
        resp = self._table.get_item(Key={"userId": user_id, "tripId": trip_id})
        item = resp.get("Item")
        return TripEntity(**item) if item else None

    def delete(self, user_id: str, trip_id: str) -> None:
        self._table.delete_item(Key={"userId": user_id, "tripId": trip_id})
