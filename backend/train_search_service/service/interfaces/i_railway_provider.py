"""Railway data provider interface."""

from __future__ import annotations

from abc import ABC, abstractmethod
from typing import Any, Optional


class IRailwayProvider(ABC):
    @abstractmethod
    async def search_stations(self, query: str) -> dict[str, Any]:
        """Autocomplete stations by name or code."""

    @abstractmethod
    async def get_trains_between(
        self, from_code: str, to_code: str, date_str: Optional[str] = None
    ) -> dict[str, Any]:
        """Fetch trains between two station codes with live status."""

    @abstractmethod
    async def get_station_live_board(self, station_code: str) -> dict[str, Any]:
        """Fetch live station-indicator board for a station code."""

    @abstractmethod
    async def get_train_stops(self, train_no: str) -> dict[str, Any]:
        """Fetch scheduled intermediate halts for a train."""
