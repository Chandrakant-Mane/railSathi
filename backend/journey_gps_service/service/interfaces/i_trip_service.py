from abc import ABC, abstractmethod
from datetime import datetime
from typing import List, Optional

from journey_gps_service.dto.gps_update_dto import (
    AwakeAckRes,
    CreateTripReq,
    GpsUpdateReq,
    GpsUpdateRes,
    TrackingStatusRes,
    UpdateAlarmReq,
    UpdateAlarmRes,
)
from journey_gps_service.entity.trip_entity import JourneyDTO


class ITripService(ABC):
    @abstractmethod
    def create_trip(self, user_id: str, req: CreateTripReq) -> JourneyDTO:
        raise NotImplementedError

    @abstractmethod
    def list_trips(self, user_id: str) -> List[JourneyDTO]:
        raise NotImplementedError

    @abstractmethod
    def get_trip(self, user_id: str, trip_id: str) -> JourneyDTO:
        raise NotImplementedError

    @abstractmethod
    def delete_trip(self, user_id: str, trip_id: str) -> None:
        raise NotImplementedError

    @abstractmethod
    def delete_leg(self, user_id: str, trip_id: str, leg_number: int) -> None:
        raise NotImplementedError

    @abstractmethod
    def update_alarm(
        self, user_id: str, trip_id: str, req: UpdateAlarmReq
    ) -> UpdateAlarmRes:
        raise NotImplementedError

    @abstractmethod
    def ingest_gps(
        self,
        user_id: str,
        trip_id: str,
        req: GpsUpdateReq,
        now_dt: Optional[datetime] = None,
    ) -> GpsUpdateRes:
        raise NotImplementedError

    @abstractmethod
    def acknowledge_awake(self, user_id: str, trip_id: str) -> AwakeAckRes:
        raise NotImplementedError

    @abstractmethod
    def get_tracking_status(self, user_id: str, trip_id: str) -> TrackingStatusRes:
        raise NotImplementedError
