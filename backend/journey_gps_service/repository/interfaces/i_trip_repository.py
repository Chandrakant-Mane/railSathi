from abc import ABC, abstractmethod
from typing import List, Optional

from journey_gps_service.entity.trip_entity import TripEntity


class ITripRepository(ABC):
    @abstractmethod
    def save(self, entity: TripEntity) -> TripEntity:
        raise NotImplementedError

    @abstractmethod
    def find_by_user(self, user_id: str) -> List[TripEntity]:
        raise NotImplementedError

    @abstractmethod
    def find_by_id(self, user_id: str, trip_id: str) -> Optional[TripEntity]:
        raise NotImplementedError

    @abstractmethod
    def delete(self, user_id: str, trip_id: str) -> None:
        raise NotImplementedError
