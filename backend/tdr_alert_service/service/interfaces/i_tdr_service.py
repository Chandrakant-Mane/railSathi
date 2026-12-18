from abc import ABC, abstractmethod
from typing import Any, Dict, List

from tdr_alert_service.dto.tdr_proof_dto import (
    MarkAlertsReadRequestDTO,
    TdrEvaluateRequestDTO,
    TdrEvaluateResponseDTO,
)


class ITdrService(ABC):
    """Service interface for TDR & Alert Service (LLD 5)."""

    @abstractmethod
    def evaluate_tdr(self, user_id: str, request: TdrEvaluateRequestDTO) -> TdrEvaluateResponseDTO:
        """Evaluate whether Leg 1 arrival > Leg 2 departure in IST and persist/publish TDR alert."""

    @abstractmethod
    def get_tdr_packet(self, user_id: str, trip_id: str) -> Dict[str, Any]:
        """Return PWA-compatible TdrPacket for a trip."""

    @abstractmethod
    def list_alerts(self, user_id: str) -> List[Dict[str, Any]]:
        """Return raw alerts list for GET /v1/alerts."""

    @abstractmethod
    def get_notifications_timeline(self, user_id: str) -> Dict[str, Any]:
        """Return PWA-compatible NotificationTimeline for GET /api/v1/notifications."""

    @abstractmethod
    def mark_alerts_read(
        self, user_id: str, request: MarkAlertsReadRequestDTO
    ) -> Dict[str, Any]:
        """Mark alerts as read and return updated unread count."""
