"""Cache repository interface for Train Search Microservice."""

from __future__ import annotations

from abc import ABC, abstractmethod
from typing import Any, Optional


class ISearchCacheRepository(ABC):
    @abstractmethod
    def get(self, key: str, ignore_ttl: bool = False) -> Optional[dict[str, Any]]:
        """Retrieve cached payload by key."""

    @abstractmethod
    def put(self, key: str, payload: dict[str, Any], ttl_seconds: int) -> None:
        """Persist payload with TTL."""
