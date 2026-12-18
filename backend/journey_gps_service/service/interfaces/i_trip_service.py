from abc import ABC, abstractmethod
from datetime import datetime
from typing import Any, Dict, List, Optional

from journey_gps_service.dto.gps_update_dto import (
    CreateTripRequestDTO,
    GpsUpdateRequestDTO,
    GpsUpdateResponseDTO,
)


class ITripService(ABC):
    """Service interface for Journey & GPS Tracking operations."""

    @abstractmethod
    def create_trip(self, user_id: str, request: CreateTripRequestDTO) -> Dict[str, Any]:
        """Start a new journey and persist it to TripsTable."""

    @abstractmethod
    def get_trip(self, user_id: str, trip_id: str) -> Dict[str, Any]:
        """Retrieve a single journey by ID."""

    @abstractmethod
    def list_trips(self, user_id: str) -> List[Dict[str, Any]]:
        """List all journeys for a user."""

    @abstractmethod
    def ingest_gps(
        self,
        user_id: str,
        trip_id: str,
        request: GpsUpdateRequestDTO,
        now_dt: Optional[datetime] = None,
    ) -> GpsUpdateResponseDTO:
        """Process live GPS telemetry, dead-reckoning, wake-up alarm, and SNS escalation."""

    @abstractmethod
    def acknowledge_awake(self, user_id: str, trip_id: str) -> Dict[str, Any]:
        """Mark traveler as awake and cancel pending SNS escalation."""
