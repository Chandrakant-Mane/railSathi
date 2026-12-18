from typing import Optional
from pydantic import BaseModel, Field


class ExtractReq(BaseModel):
    """Request body for POST /api/v1/documents/tickets/scan and /passes/scan."""

    documentId: Optional[str] = None
    s3Key: str = Field(..., min_length=1)
