"""In-memory TTL cache repository for Train Search Microservice."""

from __future__ import annotations

import time
from threading import Lock
from typing import Any, Optional

from train_search_service.repository.interfaces.i_search_cache_repository import (
    ISearchCacheRepository,
)


class MemorySearchCacheRepository(ISearchCacheRepository):
    def __init__(self) -> None:
        self._store: dict[str, tuple[dict[str, Any], int]] = {}
        self._lock = Lock()

    def get(self, key: str, ignore_ttl: bool = False) -> Optional[dict[str, Any]]:
        with self._lock:
            entry = self._store.get(key)
        if not entry:
            return None
        payload, ttl_epoch = entry
        if not ignore_ttl and ttl_epoch <= int(time.time()):
            return None
        return payload

    def put(self, key: str, payload: dict[str, Any], ttl_seconds: int) -> None:
        with self._lock:
            self._store[key] = (payload, int(time.time()) + ttl_seconds)
