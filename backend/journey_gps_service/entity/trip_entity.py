from dataclasses import dataclass, asdict
from decimal import Decimal
from typing import Any, Dict, Optional


@dataclass
class TripEntity:
    """DynamoDB entity representing a traveler's trip in TripsTable (PK: userId, SK: tripId)."""

    userId: str
    tripId: str
    destStation: str
    destLat: float
    destLng: float
    bufferType: str
    bufferValue: float
    isAwake: bool = False
    emergencyContact: str = ""
    pnr: Optional[str] = None
    trainNo: Optional[str] = None
    needCab: bool = False
    dropoffAddress: Optional[str] = None
    lastLat: Optional[float] = None
    lastLng: Optional[float] = None
    lastSpeedKmh: Optional[float] = None
    lastGpsAt: Optional[str] = None
    alarmTriggeredAt: Optional[str] = None
    escalationSent: bool = False
    createdAt: Optional[str] = None

    def to_dynamo_item(self) -> Dict[str, Any]:
        """Serialize entity to DynamoDB-compatible dict (floats converted to Decimal)."""
        raw = asdict(self)
        item: Dict[str, Any] = {}
        for key, value in raw.items():
            if value is None:
                continue
            if isinstance(value, float):
                item[key] = Decimal(str(value))
            else:
                item[key] = value
        return item

    @classmethod
    def from_dynamo_item(cls, item: Dict[str, Any]) -> "TripEntity":
        """Deserialize a DynamoDB item dict into a TripEntity."""
        def _to_float(val: Any) -> Optional[float]:
            if val is None:
                return None
            return float(val)

        return cls(
            userId=str(item["userId"]),
            tripId=str(item["tripId"]),
            destStation=str(item["destStation"]),
            destLat=float(item["destLat"]),
            destLng=float(item["destLng"]),
            bufferType=str(item["bufferType"]),
            bufferValue=float(item["bufferValue"]),
            isAwake=bool(item.get("isAwake", False)),
            emergencyContact=str(item.get("emergencyContact", "")),
            pnr=item.get("pnr"),
            trainNo=item.get("trainNo"),
            needCab=bool(item.get("needCab", False)),
            dropoffAddress=item.get("dropoffAddress"),
            lastLat=_to_float(item.get("lastLat")),
            lastLng=_to_float(item.get("lastLng")),
            lastSpeedKmh=_to_float(item.get("lastSpeedKmh")),
            lastGpsAt=item.get("lastGpsAt"),
            alarmTriggeredAt=item.get("alarmTriggeredAt"),
            escalationSent=bool(item.get("escalationSent", False)),
            createdAt=item.get("createdAt"),
        )
