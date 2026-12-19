from typing import Literal, Optional
from pydantic import BaseModel


class PassDTO(BaseModel):
    """API DTO aligned with frontend TravelPassSchema."""

    passId: str
    title: str
    routeLabel: str
    fromStation: str
    toStation: str
    passType: str
    passCodeLabel: str
    passCodeValue: str
    secondaryLabel: str
    secondaryValue: str
    validUntil: str
    statusLabel: str
    statusTone: Literal["success", "warning", "error"]
    footerHint: str
    actionType: Literal["QR", "LIVE_STATUS"]
    qrPayload: Optional[str] = None
    remindOption: str = "3 days"
    autoExtracted: bool = True
    linkedTripId: Optional[str] = None


class ProfileSummaryDTO(BaseModel):
    """API DTO aligned with frontend ProfileSummarySchema."""

    userId: str
    fullName: str
    initials: str
    commuterSubtitle: str
    maskedPhone: str
    walletStatus: str
    irctcLinked: bool
    avatarUrl: Optional[str] = None
    emergencyBuddy: Optional[str] = None
