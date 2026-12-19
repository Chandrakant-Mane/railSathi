"""In-memory TTL cache repository for local development & unit testing."""

from __future__ import annotations

import time
from threading import Lock
from typing import Optional

from railradar_service.entity.rail_cache_entity import RailCacheEntity
from railradar_service.repository.interfaces.i_rail_cache_repository import (
    IRailCacheRepository,
)


class MemoryRailCacheRepository(IRailCacheRepository):
    """Thread-safe in-memory implementation of IRailCacheRepository."""

    def __init__(self) -> None:
        self._store: dict[str, RailCacheEntity] = {}
        self._lock = Lock()

    def get(
        self, cache_key: str, ignore_ttl: bool = False
    ) -> Optional[RailCacheEntity]:
        with self._lock:
            entity = self._store.get(cache_key)
        if not entity:
            return None
        if not ignore_ttl and entity.ttlEpoch <= int(time.time()):
            return None
        return entity

    def put(self, entity: RailCacheEntity) -> None:
        with self._lock:
            self._store[entity.cacheKey] = entity
