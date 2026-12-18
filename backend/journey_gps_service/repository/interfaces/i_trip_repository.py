from abc import ABC, abstractmethod
from typing import List, Optional

from journey_gps_service.entity.trip_entity import TripEntity


class ITripRepository(ABC):
    """Repository interface for persisting and querying TripsTable records."""

    @abstractmethod
    def save_trip(self, trip: TripEntity) -> TripEntity:
        """Persist a new trip record."""

    @abstractmethod
    def get_trip(self, user_id: str, trip_id: str) -> Optional[TripEntity]:
        """Fetch a trip by composite key (userId, tripId)."""

    @abstractmethod
    def list_trips(self, user_id: str) -> List[TripEntity]:
        """List all trips belonging to a user."""

    @abstractmethod
    def update_trip(self, trip: TripEntity) -> TripEntity:
        """Update an existing trip record."""
