from typing import Optional
from pydantic import BaseModel, Field


class ExtractedTicketDTO(BaseModel):
    """Structured ticket/pass extraction output aligned with frontend ParsedTicketSchema."""

    documentId: Optional[str] = None
    isValidTicket: bool = Field(
        default=True,
        description="True if the image is a valid railway ticket or monthly pass; False otherwise.",
    )
    sourceType: str = Field(
        default="IRCTC e-Ticket",
        description="Document type such as 'IRCTC e-Ticket', 'UTS Ticket', or 'Monthly UTS Season Pass'.",
    )
    confidence: float = Field(
        default=0.0,
        ge=0.0,
        le=1.0,
        description="Extraction confidence score between 0.0 and 1.0.",
    )
    autoExtracted: bool = True
    trainNo: str = ""
    trainName: str = ""
    pnr: str = ""
    platform: str = ""
    fromStation: str = ""
    departureTime: str = ""
    toStation: str = ""
    arrivalTime: str = ""
    hasConnectingLeg: bool = False
    leg2TrainNo: str = ""
    leg2TrainName: str = ""
    leg2FromStation: str = ""
    leg2DepartureTime: str = ""
    leg2ToStation: str = ""
    leg2ArrivalTime: str = ""
    leg2Platform: str = ""
    expiryDate: Optional[str] = Field(
        default=None,
        description="Pass expiry date in YYYY-MM-DD format if applicable, else null.",
    )
    passType: Optional[str] = Field(
        default=None,
        description="MONTHLY_UTS_SEASON | IRCTC_ETICKET | UTS_TICKET",
    )
