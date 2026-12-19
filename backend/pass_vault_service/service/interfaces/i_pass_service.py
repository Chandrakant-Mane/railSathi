from abc import ABC, abstractmethod
from typing import List

from pass_vault_service.dto.pass_dto import PassDTO, ProfileSummaryDTO
from pass_vault_service.pojo.req.create_pass_req import CreatePassReq


class IPassService(ABC):
    """Service interface for Pass Vault & Reminder operations."""

    @abstractmethod
    def get_profile(self, user_id: str, claims: dict | None = None) -> ProfileSummaryDTO:
        raise NotImplementedError

    @abstractmethod
    def list_passes(self, user_id: str) -> List[PassDTO]:
        raise NotImplementedError

    @abstractmethod
    def create_pass(
        self,
        user_id: str,
        req: CreatePassReq,
        user_email: str | None = None,
    ) -> PassDTO:
        raise NotImplementedError

    @abstractmethod
    def upsert_pass(
        self,
        user_id: str,
        pass_id: str,
        req: CreatePassReq,
        user_email: str | None = None,
    ) -> PassDTO:
        raise NotImplementedError

    @abstractmethod
    def delete_pass(self, user_id: str, pass_id: str) -> None:
        raise NotImplementedError
