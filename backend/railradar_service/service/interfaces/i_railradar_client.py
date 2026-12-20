"""Interface for external RailRadar API client."""

from __future__ import annotations

from abc import ABC, abstractmethod
from typing import Any, Optional


class IRailRadarClient(ABC):
    @abstractmethod
    async def get_live_train(
        self, train_no: str, date: Optional[str] = None
    ) -> dict[str, Any]:
        """Fetch live running status for a train."""

    @abstractmethod
    async def get_train_route(self, train_no: str) -> dict[str, Any]:
        """Fetch GeoJSON route geometry and stops for a train."""

    @abstractmethod
    async def get_trains_between(
        self, from_code: str, to_code: str, date: Optional[str] = None
    ) -> dict[str, Any]:
        """Fetch trains running between two stations with live status."""

    @abstractmethod
    async def get_pnr_status(self, pnr: str) -> dict[str, Any]:
        """Fetch PNR status enquiry."""

    @abstractmethod
    async def search_stations(self, query: str) -> dict[str, Any]:
        """Search Indian Railways stations by name or code."""

    @abstractmethod
    async def get_train_schedule(self, train_no: str) -> dict[str, Any]:
        """Fetch train timetable with scheduled arrival/departure, distance, and platform."""
