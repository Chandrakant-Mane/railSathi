from typing import List, Optional
from pydantic import BaseModel, Field


class TdrEvaluateRequestDTO(BaseModel):
    """Request DTO for evaluating whether Leg 1 delay causes a missed Leg 2 connection."""

    userId: Optional[str] = None
    tripId: Optional[str] = None
    pnr: str = "4829104821"
    trainNo: str = "12952"
    leg1ArrivalIst: str = Field(..., description="Actual/estimated Leg 1 arrival in IST (HH:MM or ISO-8601)")
    leg2DepIst: str = Field(..., description="Leg 2 scheduled/actual departure in IST (HH:MM or ISO-8601)")
    leg1TrainName: Optional[str] = None
    leg2TrainNo: Optional[str] = None
    fromStation: Optional[str] = None
    transferStation: Optional[str] = None
    platform: Optional[str] = None
    delayMinutes: Optional[int] = None


class TdrEvaluateResponseDTO(BaseModel):
    """Response DTO for POST /v1/tdr/evaluate and POST /api/v1/trips/{tripId}/tdr."""

    missed: bool
    deadlineIst: Optional[str] = None
    reason: str
    copyProof: str
    alertId: Optional[str] = None
    tripId: Optional[str] = None
    pnr: Optional[str] = None
    remainingMinutes: int = 0
    portalUrl: Optional[str] = None


class MarkAlertsReadRequestDTO(BaseModel):
    """Request DTO for marking one or more alerts as read."""

    userId: Optional[str] = None
    alertIds: List[str] = Field(default_factory=list)
