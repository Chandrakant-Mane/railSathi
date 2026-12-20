"""Interface for RailRadar & Availability business service."""

from __future__ import annotations

from abc import ABC, abstractmethod
from typing import Optional

from railradar_service.entity.rail_cache_entity import (
    DemoOverrideRequest,
    EvaluateTripRequest,
    JourneyEvaluateResponse,
    LiveTrainStatusResponse,
    NextTrainsListResponse,
    PnrStatusResponse,
    RouteGeometryResponse,
    TrainScheduleResponse,
)


class IRailService(ABC):
    @abstractmethod
    async def lookup_pnr(self, pnr: str) -> PnrStatusResponse:
        """Fetch and sanitize PNR status (PII stripped)."""

    @abstractmethod
    async def get_live_train_status(
        self,
        train_no: str,
        date: Optional[str] = None,
        sim_mode: Optional[str] = None,
    ) -> LiveTrainStatusResponse:
        """Fetch live train delay, current station, and platform with cache/GPS fallback."""

    @abstractmethod
    async def get_route_geometry(
        self, train_no: str, to_station: Optional[str] = None
    ) -> RouteGeometryResponse:
        """Fetch GeoJSON route geometry mapped to Leaflet [lat, lon] coordinates."""

    @abstractmethod
    async def get_train_schedule(
        self, train_no: str, to_station: Optional[str] = None
    ) -> TrainScheduleResponse:
        """Fetch station-by-station scheduled and actual/expected arrival & departure times."""

    @abstractmethod
    async def get_next_trains(
        self,
        from_station: str,
        to_station: str,
        after_epoch: Optional[int] = None,
        after_hhmm: Optional[str] = None,
        filter_mode: str = "ALL",
    ) -> NextTrainsListResponse:
        """Fetch upcoming trains between two stations after missed arrival time."""

    @abstractmethod
    async def set_demo_override(self, request: DemoOverrideRequest) -> dict:
        """Persist a temporary simulated delay override for testing connection risk."""

    @abstractmethod
    async def evaluate_trip(
        self, trip_id: str, request: Optional[EvaluateTripRequest] = None
    ) -> JourneyEvaluateResponse:
        """Validate multi-leg sequence, apply T-1h smart polling, and compute connection risk."""
