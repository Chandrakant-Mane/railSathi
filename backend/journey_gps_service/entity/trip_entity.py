from typing import List, Literal, Optional
from pydantic import BaseModel, Field


class TrainLegDTO(BaseModel):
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
    delayMinutes: int = 0
    statusLabel: str = "On time"
    remainingKm: Optional[float] = None
    coachSeat: Optional[str] = None
    onboarded: bool = False


class JourneyDTO(BaseModel):
    """API DTO aligned with frontend JourneySchema."""

    tripId: str
    title: str
    corridorSummary: str
    pnr: str
    riskLevel: Literal["SAFE", "MODERATE_RISK", "HIGH_RISK", "MISSED"] = "SAFE"
    riskLabel: str = "Safe Connection"
    transferBufferMin: int = 30
    transferStation: str
    transferStationCode: str
    walkPace: Literal["SOLO_LIGHT", "STANDARD", "FAMILY_HEAVY"] = "STANDARD"
    wakeLeadMin: int = 20
    alarmMode: Literal["TIME", "STATION"] = "TIME"
    wakeStopsBefore: int = 2
    activeLegNumber: int = 1
    destStation: Optional[str] = None
    destLat: float = 18.5289
    destLng: float = 73.8744
    isAwake: bool = False
    liveSpeedKmh: float = 0.0
    liveDelayMinutes: int = 0
    updatedAgoLabel: str = "Saved just now"
    dataSourceLabel: str = "Ticket OCR • Saved"
    leg1: TrainLegDTO
    leg2: Optional[TrainLegDTO] = None
    additionalLegs: List[TrainLegDTO] = Field(default_factory=list)


class TripEntity(JourneyDTO):
    """Persistence entity stored in TripsTable or local JSON store."""

    userId: str
    journeyEndDate: Optional[str] = None
    ttlEpoch: Optional[int] = None
    createdAtIst: str = ""
    lastLat: Optional[float] = None
    lastLng: Optional[float] = None
    lastSpeedKmh: Optional[float] = None
    lastGpsAt: Optional[str] = None
    lastEtaMins: Optional[float] = None
    lastDistanceKm: Optional[float] = None
    trackingMode: str = "GPS"
    triggerAlarm: bool = False
