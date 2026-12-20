"""RailRadar API provider implementation."""

from __future__ import annotations

from typing import Any, Optional

from train_search_service.config.search_config import SearchConfig
from train_search_service.http.http_client import SearchHttpClient
from train_search_service.service.interfaces.i_railway_provider import IRailwayProvider


class RailRadarProviderImpl(IRailwayProvider):
    def __init__(self, config: SearchConfig, http_client: SearchHttpClient) -> None:
        self.config = config
        self.http = http_client

    def _headers(self) -> dict[str, str]:
        return {
            "Authorization": f"Bearer {self.config.resolve_api_key()}",
            "Accept": "application/json",
        }

    async def search_stations(self, query: str) -> dict[str, Any]:
        url = f"{self.config.railradar_base_url}/v1/stations/search"
        return await self.http.get_json(
            url, headers=self._headers(), params={"q": query.strip()}
        )

    async def get_trains_between(
        self, from_code: str, to_code: str, date_str: Optional[str] = None
    ) -> dict[str, Any]:
        url = (
            f"{self.config.railradar_base_url}/v1/trains/between/"
            f"{from_code.upper()}/{to_code.upper()}"
        )
        params: dict[str, Any] = {"live": "true"}
        if date_str:
            params["date"] = date_str
        return await self.http.get_json(url, headers=self._headers(), params=params)

    async def get_station_live_board(self, station_code: str) -> dict[str, Any]:
        url = f"{self.config.railradar_base_url}/v1/stations/{station_code.upper()}/live"
        return await self.http.get_json(url, headers=self._headers())

    async def get_train_stops(self, train_no: str) -> dict[str, Any]:
        url = f"{self.config.railradar_base_url}/v1/trains/{train_no.strip()}"
        return await self.http.get_json(
            url, headers=self._headers(), params={"haltsOnly": "true"}
        )
