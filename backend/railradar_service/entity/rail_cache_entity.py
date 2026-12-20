"""Entity and DTO schemas for RailRadar & Availability Service (LLD 4)."""

from __future__ import annotations

from typing import Any, Literal, Optional

from pydantic import BaseModel, Field, field_validator


class RailCacheEntity(BaseModel):
    """DynamoDB RailCacheTable item schema."""

    cacheKey: str
    cacheType: Literal[
        "LIVE", "ROUTE", "PNR", "BETWEEN", "DEMO_OVERRIDE", "TRIP", "STATION", "SPEED_SAMPLE"
    ]
    payload: dict[str, Any]
    updatedAtEpoch: int
    ttlEpoch: int


class PnrRequest(BaseModel):
    pnr: str = Field(..., description="10-digit Indian Railways PNR")

    @field_validator("pnr")
    @classmethod
    def validate_pnr(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned.isdigit() or len(cleaned) != 10:
            raise ValueError("PNR must be a 10-digit numeric string.")
        return cleaned


class PnrPassengerStatus(BaseModel):
    """Sanitized passenger status with all PII (name, age, gender) stripped."""

    passengerNumber: int
    bookingStatus: str
    currentStatus: str
    coachId: Optional[str] = None
    berthNumber: Optional[int] = None
    berthType: Optional[str] = None
    status: str


class PnrStatusResponse(BaseModel):
    pnrNumber: str
    trainNumber: str
    trainName: str
    fromCode: str
    fromName: str
    toCode: str
    toName: str
    journeyDate: str
    classCode: str
    quota: str
    chartStatus: str
    chartingStatusMessage: str
    passengers: list[PnrPassengerStatus]
    source: str = "railradar"


class LiveTrainStatusResponse(BaseModel):
    trainNo: str
    trainName: str
    startDate: str
    status: str
    isLive: bool
    delayMinutes: int
    currentStationCode: str
    currentStationName: str
    nextStationCode: str = ""
    nextStationName: str = ""
    platform: str = ""
    currentLat: Optional[float] = None
    currentLon: Optional[float] = None
    avgSpeedKmh: float = 0.0
    lastUpdatedAt: str
    dataSource: Literal["RAILRADAR", "CACHE", "FALLBACK_GPS", "DEMO_OVERRIDE"] = "RAILRADAR"


class StationNode(BaseModel):
    code: str
    name: str
    lat: float
    lon: float
    role: Literal["ORIGIN", "CURRENT", "JUNCTION", "INTERMEDIATE", "DESTINATION"]


class RouteGeometryResponse(BaseModel):
    """Matches frontend RouteGeometrySchema in railSchemas.ts."""

    trainNo: str
    completedCoords: list[tuple[float, float]]
    upcomingCoords: list[tuple[float, float]]
    onwardCoords: Optional[list[tuple[float, float]]] = None
    stations: list[StationNode]
    currentPosition: tuple[float, float]


class ScheduleStopResponse(BaseModel):
    code: str
    name: str
    distanceKm: float = 0.0
    platform: str = ""
    scheduledArrival: str = ""
    actualArrival: str = ""
    scheduledDeparture: str = ""
    actualDeparture: str = ""
    day: int = 1
    isCurrent: bool = False
    isPassed: bool = False


class TrainScheduleResponse(BaseModel):
    trainNo: str
    trainName: str
    status: str
    delayMinutes: int
    currentStationCode: str = ""
    currentStationName: str = ""
    nextStationCode: str = ""
    nextStationName: str = ""
    avgSpeedKmh: float = 0.0
    stops: list[ScheduleStopResponse]


class AlternateTrain(BaseModel):
    """Matches frontend AlternateTrainSchema in railSchemas.ts."""

    trainNo: str
    trainName: str
    departsTime: str
    platform: str
    arrivesTime: str
    durationLabel: str
    statusLabel: str
    isOnTime: bool
    isDirect: bool
    highlighted: bool = False


class NextTrainsListResponse(BaseModel):
    """Matches frontend NextTrainsListSchema in railSchemas.ts."""

    fromStation: str
    toStation: str
    afterTimeLabel: str
    trains: list[AlternateTrain]


class DemoOverrideRequest(BaseModel):
    tripId: str
    trainNo: Optional[str] = None
    delayMinutes: int = Field(..., ge=0, le=1440)


class LegInput(BaseModel):
    trainNo: str
    trainName: str = ""
    pnr: str = ""
    platform: str = ""
    fromStation: str
    fromCode: str = ""
    toStation: str
    toCode: str = ""
    scheduledDeparture: str  # HH:MM or ISO-8601
    scheduledArrival: str    # HH:MM or ISO-8601
    delayMinutes: int = 0
    onboarded: bool = False


class EvaluateTripRequest(BaseModel):
    """Request body for POST /api/v1/trips/{tripId}/evaluate."""

    pnr: str = ""
    walkPace: Literal["SOLO_LIGHT", "STANDARD", "FAMILY_HEAVY"] = "STANDARD"
    leg1: Optional[LegInput] = None
    leg2: Optional[LegInput] = None
    leg1DelayOverrideMin: Optional[int] = None


class TrainLegResponse(BaseModel):
    """Matches frontend TrainLegSchema."""

    legNumber: int
    trainNo: str
    trainName: str
    pnr: str
    platform: str = ""
    fromStation: str
    fromCode: str
    toStation: str
    toCode: str
    scheduledDeparture: str
    scheduledArrival: str
    estimatedTime: str
    delayMinutes: int
    statusLabel: str
    remainingKm: Optional[float] = None
    coachSeat: Optional[str] = None
    onboarded: bool = False


class JourneyEvaluateResponse(BaseModel):
    """Matches frontend JourneySchema."""

    tripId: str
    title: str
    corridorSummary: str
    pnr: str
    riskLevel: Literal["SAFE", "MODERATE_RISK", "HIGH_RISK", "MISSED"]
    riskLabel: str
    transferBufferMin: int
    transferStation: str
    transferStationCode: str
    walkPace: Literal["SOLO_LIGHT", "STANDARD", "FAMILY_HEAVY"] = "STANDARD"
    liveSpeedKmh: float
    liveDelayMinutes: int
    updatedAgoLabel: str
    dataSourceLabel: str
    leg1: TrainLegResponse
    leg2: Optional[TrainLegResponse] = None
    leg2PollingStatus: Literal["POLLED", "SCHEDULED", "NOT_APPLICABLE"] = "NOT_APPLICABLE"
