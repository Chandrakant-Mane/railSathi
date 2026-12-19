"""Interface for RailCacheTable persistence."""

from __future__ import annotations

from abc import ABC, abstractmethod
from typing import Optional

from railradar_service.entity.rail_cache_entity import RailCacheEntity


class IRailCacheRepository(ABC):
    @abstractmethod
    def get(self, cache_key: str, ignore_ttl: bool = False) -> Optional[RailCacheEntity]:
        """Retrieve a cached item by key. If ignore_ttl=True, return stale item for fallback."""

    @abstractmethod
    def put(self, entity: RailCacheEntity) -> None:
        """Persist a cache item with TTL."""
