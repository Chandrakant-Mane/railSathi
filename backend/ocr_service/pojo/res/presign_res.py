from pydantic import BaseModel


class PresignRes(BaseModel):
    """Response body for POST /api/v1/documents/presigned-urls."""

    uploadUrl: str
    documentId: str
    s3Key: str
