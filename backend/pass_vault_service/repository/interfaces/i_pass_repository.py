from abc import ABC, abstractmethod
from typing import List, Optional

from pass_vault_service.entity.pass_entity import PassEntity


class IPassRepository(ABC):
    """Repository interface for Pass Vault persistence (DynamoDB or local JSON)."""

    @abstractmethod
    def save(self, entity: PassEntity) -> PassEntity:
        raise NotImplementedError

    @abstractmethod
    def find_by_user(self, user_id: str) -> List[PassEntity]:
        raise NotImplementedError

    @abstractmethod
    def find_by_id(self, user_id: str, pass_id: str) -> Optional[PassEntity]:
        raise NotImplementedError

    @abstractmethod
    def find_by_pnr(self, user_id: str, pnr: str) -> Optional[PassEntity]:
        raise NotImplementedError

    @abstractmethod
    def find_duplicate_pass(
        self,
        user_id: str,
        from_station: str,
        to_station: str,
        pass_type: str,
        valid_until: str,
    ) -> Optional[PassEntity]:
        raise NotImplementedError

    @abstractmethod
    def delete(self, user_id: str, pass_id: str) -> None:
        raise NotImplementedError
