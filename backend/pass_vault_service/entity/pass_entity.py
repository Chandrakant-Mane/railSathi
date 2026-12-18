from typing import List, Literal, Optional
from pydantic import BaseModel, Field


class PassEntity(BaseModel):
    """Persistence entity stored in DynamoDB PassesTable or local JSON store."""

    userId: str
    passId: str
    title: str
    routeLabel: str
    fromStation: str
    toStation: str
    passType: str
    passCodeLabel: str = "Pass Type"
    passCodeValue: str = ""
    secondaryLabel: str = "Valid Until"
    secondaryValue: str = ""
    validFrom: Optional[str] = None
    validUntil: str
    statusLabel: str = "Active"
    statusTone: Literal["success", "warning", "error"] = "success"
    footerHint: str = "Saved in Pass Vault"
    actionType: Literal["QR", "LIVE_STATUS"] = "QR"
    qrPayload: Optional[str] = None
    remindOption: str = "3 days"
    autoExtracted: bool = True
    linkedTripId: Optional[str] = None
    pnr: Optional[str] = None
    remindDays: List[int] = Field(default_factory=lambda: [3, 1, 0])
    scheduleArns: List[str] = Field(default_factory=list)
    createdAtIst: str = ""
    updatedAtIst: str = ""
    ttlEpoch: Optional[int] = None
