from abc import ABC, abstractmethod
from typing import List, Optional

from tdr_alert_service.entity.alert_entity import AlertEntity


class IAlertRepository(ABC):
    """Repository interface for persisting and querying AlertsTable records."""

    @abstractmethod
    def save_alert(self, alert: AlertEntity) -> AlertEntity:
        """Persist an alert record in AlertsTable."""

    @abstractmethod
    def get_alert(self, user_id: str, alert_id: str) -> Optional[AlertEntity]:
        """Fetch an alert by composite key (userId, alertId)."""

    @abstractmethod
    def list_alerts(self, user_id: str) -> List[AlertEntity]:
        """List all alerts for a given userId."""

    @abstractmethod
    def mark_alerts_read(self, user_id: str, alert_ids: List[str]) -> List[AlertEntity]:
        """Mark the specified alertIds as read for a user."""
