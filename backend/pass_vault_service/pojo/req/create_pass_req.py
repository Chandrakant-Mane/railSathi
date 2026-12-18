from typing import Literal, Optional
from pydantic import BaseModel, Field


class CreatePassReq(BaseModel):
    """Request body for POST /api/v1/users/me/passes and PUT /api/v1/users/me/passes/{passId}."""

    passId: Optional[str] = None
    title: Optional[str] = None
    routeLabel: Optional[str] = None
    fromStation: str = Field(..., min_length=1)
    toStation: str = Field(..., min_length=1)
    passType: str = Field(default="Monthly UTS Season", min_length=1)
    passCodeLabel: str = "Pass Type"
    passCodeValue: Optional[str] = None
    secondaryLabel: str = "Valid Until"
    secondaryValue: Optional[str] = None
    validFrom: Optional[str] = None
    validUntil: str = Field(..., min_length=1)
    statusLabel: Optional[str] = None
    statusTone: Optional[Literal["success", "warning", "error"]] = None
    footerHint: Optional[str] = None
    actionType: Literal["QR", "LIVE_STATUS"] = "QR"
    qrPayload: Optional[str] = None
    remindOption: str = "3 days"
    autoExtracted: bool = True
    linkedTripId: Optional[str] = None
    pnr: Optional[str] = None
