from enum import Enum
from typing import Optional
from pydantic import BaseModel, Field, model_validator


class TrackingMode(str, Enum):
    """Shared TrackingMode enum from SHARED_CONTRACTS.md."""

    GPS = "GPS"
    DEAD_RECKONING = "DEAD_RECKONING"
    DEMO = "DEMO"


class BufferType(str, Enum):
    """Shared BufferType enum from SHARED_CONTRACTS.md (plus LLD3 aliases)."""

    TIME_10M = "TIME_10M"
    TIME_15M = "TIME_15M"
    DIST_2KM = "DIST_2KM"
    TIME = "TIME"
    DIST = "DIST"


class CreateTripRequestDTO(BaseModel):
    """Request DTO for creating a new trip (supports direct LLD3 and PWA ticket payloads)."""

    userId: Optional[str] = None
    destStation: Optional[str] = None
    destLat: Optional[float] = None
    destLng: Optional[float] = None
    bufferType: str = BufferType.TIME_15M.value
    bufferValue: Optional[float] = None
    emergencyContact: str = ""
    pnr: Optional[str] = None
    trainNo: Optional[str] = None
    needCab: bool = False
    dropoffAddress: Optional[str] = None
    # PWA Save Journey payload fields
    ticket: Optional[dict] = None
    walkPace: Optional[str] = None
    wakeLeadMin: Optional[int] = Field(default=None, ge=5, le=60)

    @model_validator(mode="after")
    def validate_destination(self) -> "CreateTripRequestDTO":
        """Normalize destination fields from either direct payload or nested ticket object."""
        if self.ticket:
            if not self.destStation:
                self.destStation = (
                    self.ticket.get("leg2ToStation")
                    or self.ticket.get("toStation")
                    or "Destination"
                )
            if not self.pnr:
                self.pnr = self.ticket.get("pnr")
            if not self.trainNo:
                self.trainNo = self.ticket.get("trainNo")
            if self.destLat is None:
                self.destLat = float(self.ticket.get("destLat", 18.5289))
            if self.destLng is None:
                self.destLng = float(self.ticket.get("destLng", 73.8744))

        if not self.destStation or self.destLat is None or self.destLng is None:
            raise ValueError("destStation, destLat, and destLng are required")

        if self.wakeLeadMin is not None and self.bufferValue is None:
            self.bufferType = BufferType.TIME.value
            self.bufferValue = float(self.wakeLeadMin)
        elif self.bufferValue is None:
            if self.bufferType == BufferType.TIME_10M.value:
                self.bufferValue = 10.0
            elif self.bufferType == BufferType.DIST_2KM.value:
                self.bufferValue = 2.0
            else:
                self.bufferValue = 15.0
        return self


class GpsUpdateRequestDTO(BaseModel):
    """Request DTO for GPS telemetry ingestion (supports both LLD3 and PWA telemetry shapes)."""

    lat: float = Field(..., ge=-90.0, le=90.0)
    lng: Optional[float] = Field(default=None, ge=-180.0, le=180.0)
    lon: Optional[float] = Field(default=None, ge=-180.0, le=180.0)
    speedKmh: float = Field(default=0.0, ge=0.0)
    timestamp: Optional[str] = None
    capturedAtEpoch: Optional[int] = None
    accuracyMeters: Optional[float] = Field(default=None, ge=0.0)
    userId: Optional[str] = None

    @model_validator(mode="after")
    def normalize_longitude(self) -> "GpsUpdateRequestDTO":
        """Accept either `lng` (LLD3) or `lon` (PWA ApiEndpoints)."""
        if self.lng is None and self.lon is None:
            raise ValueError("Either lng or lon must be provided")
        if self.lng is None:
            self.lng = self.lon
        return self


class GpsUpdateResponseDTO(BaseModel):
    """Response DTO returned by GPS telemetry ingestion."""

    etaMins: Optional[float]
    distanceKm: float
    mode: TrackingMode
    triggerAlarm: bool
    escalationTriggered: bool = False
