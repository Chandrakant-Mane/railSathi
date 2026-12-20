"""Real RailRadar HTTP client implementation (https://api.railradar.in/v1)."""

from __future__ import annotations

from typing import Any, Optional

from railradar_service.config.rail_config import RailConfig
from railradar_service.http.http_service_engine import HttpServiceEngine
from railradar_service.service.interfaces.i_railradar_client import IRailRadarClient


class RailRadarClientImpl(IRailRadarClient):
    def __init__(self, config: RailConfig, http_engine: HttpServiceEngine) -> None:
        self.config = config
        self.http_engine = http_engine

    def _headers(self) -> dict[str, str]:
        api_key = self.config.resolve_api_key()
        return {
            "Authorization": f"Bearer {api_key}",
            "Accept": "application/json",
        }

    async def get_live_train(
        self, train_no: str, date: Optional[str] = None
    ) -> dict[str, Any]:
        url = f"{self.config.railradar_base_url}/v1/trains/{train_no}/live"
        params = {"date": date} if date else None
        return await self.http_engine.get_json(url, headers=self._headers(), params=params)

    async def get_train_route(self, train_no: str) -> dict[str, Any]:
        url = f"{self.config.railradar_base_url}/v1/trains/{train_no}/route"
        params = {"format": "geojson", "stops": "true"}
        return await self.http_engine.get_json(url, headers=self._headers(), params=params)

    async def get_trains_between(
        self, from_code: str, to_code: str, date: Optional[str] = None
    ) -> dict[str, Any]:
        url = (
            f"{self.config.railradar_base_url}/v1/trains/between/"
            f"{from_code.upper()}/{to_code.upper()}"
        )
        params: dict[str, Any] = {"live": "true"}
        if date:
            params["date"] = date
        return await self.http_engine.get_json(url, headers=self._headers(), params=params)

    async def get_pnr_status(self, pnr: str) -> dict[str, Any]:
        url = f"{self.config.railradar_base_url}/v1/pnr/{pnr}"
        return await self.http_engine.get_json(url, headers=self._headers())

    async def search_stations(self, query: str) -> dict[str, Any]:
        url = f"{self.config.railradar_base_url}/v1/stations/search"
        return await self.http_engine.get_json(
            url, headers=self._headers(), params={"q": query.strip()}
        )

    async def get_train_schedule(self, train_no: str) -> dict[str, Any]:
        url = f"{self.config.railradar_base_url}/v1/trains/{train_no}"
        return await self.http_engine.get_json(
            url, headers=self._headers(), params={"haltsOnly": "true"}
        )
