from abc import ABC, abstractmethod
from typing import List

from journey_gps_service.dto.gps_update_dto import CreateTripReq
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
