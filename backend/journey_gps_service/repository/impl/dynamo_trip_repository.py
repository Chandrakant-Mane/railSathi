from typing import Any, List, Optional
import boto3
from boto3.dynamodb.conditions import Key

from journey_gps_service.config.app_config import AppConfig
from journey_gps_service.entity.trip_entity import TripEntity
from journey_gps_service.repository.interfaces.i_trip_repository import ITripRepository


class DynamoTripRepository(ITripRepository):
    """DynamoDB implementation of ITripRepository backed by TripsTable."""

    def __init__(self, config: AppConfig, table: Optional[Any] = None) -> None:
        if table is not None:
            self._table = table
        else:
            dynamodb = boto3.resource("dynamodb", region_name=config.aws_region)
            self._table = dynamodb.Table(config.dynamodb_trips_table)

    def save_trip(self, trip: TripEntity) -> TripEntity:
        """Insert or overwrite trip item in TripsTable."""
        self._table.put_item(Item=trip.to_dynamo_item())
        return trip

    def get_trip(self, user_id: str, trip_id: str) -> Optional[TripEntity]:
        """Retrieve a trip by PK (userId) and SK (tripId)."""
        resp = self._table.get_item(Key={"userId": user_id, "tripId": trip_id})
        item = resp.get("Item")
        if not item:
            return None
        return TripEntity.from_dynamo_item(item)

    def list_trips(self, user_id: str) -> List[TripEntity]:
        """Query all trips for a given userId."""
        resp = self._table.query(KeyConditionExpression=Key("userId").eq(user_id))
        items = resp.get("Items", [])
        return [TripEntity.from_dynamo_item(item) for item in items]

    def update_trip(self, trip: TripEntity) -> TripEntity:
        """Persist updated trip state to TripsTable."""
        self._table.put_item(Item=trip.to_dynamo_item())
        return trip
