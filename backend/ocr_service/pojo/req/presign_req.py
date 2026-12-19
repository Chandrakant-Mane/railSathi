from pydantic import BaseModel, Field


class PresignReq(BaseModel):
    """Request body for POST /api/v1/documents/presigned-urls."""

    fileName: str = Field(..., min_length=1, max_length=255)
    mimeType: str = Field(..., min_length=1)
    sizeBytes: int = Field(..., gt=0)
