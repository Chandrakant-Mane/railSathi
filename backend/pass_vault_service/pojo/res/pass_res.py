from pydantic import BaseModel
from pass_vault_service.dto.pass_dto import PassDTO


class PassRes(PassDTO):
    """Response body for single pass endpoints."""


class DeletePassRes(BaseModel):
    """Response body for DELETE /api/v1/users/me/passes/{passId}."""

    deleted: bool = True
    passId: str
