from typing import List, Literal, Optional
from pydantic import BaseModel, Field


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
