from dataclasses import asdict, dataclass
from typing import Any, Dict, Optional


@dataclass
class AlertEntity:
    """DynamoDB entity representing a TDR / missed-connection alert in AlertsTable (PK: userId, SK: alertId)."""

    userId: str
    alertId: str
    pnr: str
    tripId: str
    trainNo: str
    missed: bool
    deadlineIst: str
    reason: str
    copyProof: str
    leg1ArrivalIst: str
    leg2DepIst: str
    read: bool = False
    headline: str = ""
    leg1Label: str = "Leg 1"
    leg1Value: str = ""
    leg2Label: str = "Leg 2"
    leg2Value: str = ""
    platform: str = ""
    tone: str = "error"
    createdAt: Optional[str] = None

    def to_dynamo_item(self) -> Dict[str, Any]:
        """Serialize entity to a DynamoDB-compatible dict."""
        raw = asdict(self)
        return {k: v for k, v in raw.items() if v is not None}

    @classmethod
    def from_dynamo_item(cls, item: Dict[str, Any]) -> "AlertEntity":
        """Deserialize a DynamoDB item dict into an AlertEntity."""
        return cls(
            userId=str(item["userId"]),
            alertId=str(item["alertId"]),
            pnr=str(item.get("pnr", "")),
            tripId=str(item.get("tripId", "")),
            trainNo=str(item.get("trainNo", "")),
            missed=bool(item.get("missed", False)),
            deadlineIst=str(item.get("deadlineIst", "")),
            reason=str(item.get("reason", "")),
            copyProof=str(item.get("copyProof", "")),
            leg1ArrivalIst=str(item.get("leg1ArrivalIst", "")),
            leg2DepIst=str(item.get("leg2DepIst", "")),
            read=bool(item.get("read", False)),
            headline=str(item.get("headline", "")),
            leg1Label=str(item.get("leg1Label", "Leg 1")),
            leg1Value=str(item.get("leg1Value", "")),
            leg2Label=str(item.get("leg2Label", "Leg 2")),
            leg2Value=str(item.get("leg2Value", "")),
            platform=str(item.get("platform", "")),
            tone=str(item.get("tone", "error")),
            createdAt=item.get("createdAt"),
        )
