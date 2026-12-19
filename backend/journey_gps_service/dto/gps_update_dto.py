from enum import Enum
from typing import List, Literal, Optional
from pydantic import BaseModel, Field, model_validator


class TrackingMode(str, Enum):
    """Shared TrackingMode enum from SHARED_CONTRACTS.md."""

    GPS = "GPS"
    DEAD_RECKONING = "DEAD_RECKONING"
    DEMO = "DEMO"


class ConnectingLegInput(BaseModel):
    trainNo: str = ""
    trainName: str = ""
    pnr: str = ""
    fromStation: str = ""
    departureTime: str = ""
    toStation: str = ""
    arrivalTime: str = ""
    platform: str = ""


class TicketInput(BaseModel):
    documentId: Optional[str] = None
    sourceType: str = "IRCTC e-Ticket"
    confidence: float = 1.0
    autoExtracted: bool = False
    trainNo: str = Field(..., min_length=1)
    trainName: str = ""
    pnr: str = ""
    platform: str = ""
    fromStation: str = Field(..., min_length=1)
    departureTime: str = ""
    toStation: str = Field(..., min_length=1)
    arrivalTime: str = ""
    hasConnectingLeg: bool = False
    leg2TrainNo: str = ""
    leg2TrainName: str = ""
    leg2FromStation: str = ""
    leg2DepartureTime: str = ""
    leg2ToStation: str = ""
    leg2ArrivalTime: str = ""
    leg2Platform: str = ""
    additionalLegs: List[ConnectingLegInput] = Field(default_factory=list)


class CreateTripReq(BaseModel):
    """Request body for POST /api/v1/trips matching JourneyClientServiceImpl."""

    ticket: TicketInput
    walkPace: Literal["SOLO_LIGHT", "STANDARD", "FAMILY_HEAVY"] = "STANDARD"
    wakeLeadMin: Optional[int] = Field(default=None, ge=5, le=60)
    destLat: Optional[float] = None
    destLng: Optional[float] = None
    bufferType: Optional[str] = None
    bufferValue: Optional[float] = None
    emergencyContact: str = ""


class GpsUpdateReq(BaseModel):
    """Request DTO for GPS telemetry ingestion (supports both LLD3 and PWA telemetry shapes)."""

    lat: float = Field(..., ge=-90.0, le=90.0)
    lng: Optional[float] = Field(default=None, ge=-180.0, le=180.0)
    lon: Optional[float] = Field(default=None, ge=-180.0, le=180.0)
    speedKmh: float = Field(default=0.0, ge=0.0)
    timestamp: Optional[str] = None
    capturedAtEpoch: Optional[int] = None
    accuracyMeters: Optional[float] = Field(default=None, ge=0.0)

    @model_validator(mode="after")
    def normalize_longitude(self) -> "GpsUpdateReq":
        if self.lng is None and self.lon is None:
            raise ValueError("Either lng or lon must be provided")
        if self.lng is None:
            self.lng = self.lon
        return self


class GpsUpdateRes(BaseModel):
    """Response DTO returned by GPS telemetry ingestion."""

    etaMins: Optional[float]
    distanceKm: float
    mode: TrackingMode
    triggerAlarm: bool
    escalationTriggered: bool = False


class AwakeAckRes(BaseModel):
    """Response DTO returned by wake-up acknowledgement."""

    tripId: str
    userId: str
    isAwake: bool = True
    acknowledged: bool = True
    escalationCancelled: bool = True
    escalationSecondsLeft: int = 0
