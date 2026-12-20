"""Unit tests for independent Train Search Microservice."""

from __future__ import annotations

import unittest
from typing import Any, Optional

from fastapi.testclient import TestClient

from train_search_service.config.search_config import SearchConfig
from train_search_service.controller.search_controller import get_train_search_service
from train_search_service.exception.global_exception_handler import SearchServiceError
from train_search_service.main import app
from train_search_service.repository.impl.memory_search_cache_repository import (
    MemorySearchCacheRepository,
)
from train_search_service.service.impl.train_search_service_impl import (
    TrainSearchServiceImpl,
)
from train_search_service.service.interfaces.i_railway_provider import IRailwayProvider


def _cfg() -> SearchConfig:
    return SearchConfig(
        railradar_base_url="https://api.railradar.in",
        railradar_api_key_param="",
        railradar_timeout_sec=5.0,
        railradar_max_retries=1,
        cache_backend="memory",
        dynamodb_search_cache_table="RailCacheTable",
        aws_region="ap-south-1",
        station_cache_ttl_seconds=86400,
        schedule_cache_ttl_seconds=1800,
        live_cache_ttl_seconds=30,
        app_timezone="Asia/Kolkata",
        cors_origins=("*",),
        _direct_api_key="test-key",
    )


class _StubProvider(IRailwayProvider):
    async def search_stations(self, query: str) -> dict[str, Any]:
        return {
            "success": True,
            "data": [
                {"code": "PUNE", "name": "Pune Junction", "city": "Pune"},
                {"code": "DR", "name": "Dadar Central", "city": "Mumbai"},
            ],
        }

    async def get_trains_between(
        self, from_code: str, to_code: str, date_str: Optional[str] = None
    ) -> dict[str, Any]:
        return {
            "success": True,
            "data": {
                "from": {"code": from_code, "name": "Pune Junction"},
                "to": {"code": to_code, "name": "Dadar Central"},
                "trains": [
                    {
                        "train": {
                            "number": "11022",
                            "name": "Dadar Central Chalukya Express",
                            "type": "Express",
                            "runDays": ["mon", "tue", "wed", "thu", "fri", "sat", "sun"],
                        },
                        "from": {"code": from_code, "departure": "02:10", "platform": "4"},
                        "to": {"code": to_code, "arrival": "05:45"},
                        "duration": 215,
                        "live": {"type": "running", "delayMinutes": 0},
                    },
                    {
                        "train": {
                            "number": "98220",
                            "name": "Panvel - Mumbai CSMT Slow Local",
                            "type": "Mumbai Suburban EMU",
                            "runDays": ["mon", "tue", "wed", "thu", "fri", "sat", "sun"],
                        },
                        "from": {"code": from_code, "departure": "04:50", "platform": "2"},
                        "to": {"code": to_code, "arrival": "05:10"},
                        "duration": 20,
                        "live": {"type": "running", "delayMinutes": 4},
                    },
                ],
            },
        }

    async def get_station_live_board(self, station_code: str) -> dict[str, Any]:
        return {
            "success": True,
            "data": {
                "station": {"code": station_code, "name": "Ghat Kopar"},
                "window": {"from": "04:36", "to": "10:36"},
                "trains": [
                    {
                        "train": {
                            "number": "95703",
                            "name": "Mumbai CSMT - Kalyan Local",
                            "type": "Mumbai Suburban EMU",
                            "source": {"name": "CSMT"},
                            "destination": {"name": "Kalyan"},
                        },
                        "schedule": {"departure": "04:53", "platform": "1"},
                        "live": {"delayMinutes": 30},
                    }
                ],
            },
        }

    async def get_train_stops(self, train_no: str) -> dict[str, Any]:
        return {
            "success": True,
            "data": {
                "train": {"name": "Test Express"},
                "route": [
                    {
                        "sequence": 1,
                        "station": {"code": "PUNE", "name": "Pune Junction"},
                        "departure": "02:10",
                        "platform": "4",
                        "distance": 0,
                    }
                ],
            },
        }


class TestTrainSearchService(unittest.IsolatedAsyncioTestCase):
    def setUp(self) -> None:
        self.svc = TrainSearchServiceImpl(_cfg(), _StubProvider(), MemorySearchCacheRepository())

    async def test_express_search_filters_out_local_trains(self) -> None:
        res = await self.svc.search_trains("PUNE", "DR", category="EXPRESS")
        self.assertEqual(res.count, 1)
        self.assertEqual(res.trains[0].trainNo, "11022")
        self.assertTrue(res.trains[0].runsDaily)

    async def test_local_search_filters_only_local_trains(self) -> None:
        res = await self.svc.search_trains("PUNE", "DR", category="LOCAL")
        self.assertEqual(res.count, 1)
        self.assertEqual(res.trains[0].trainNo, "98220")
        self.assertEqual(res.trains[0].speedBadge, "S")

    async def test_same_station_rejected(self) -> None:
        with self.assertRaises(SearchServiceError):
            await self.svc.search_trains("PUNE", "PUNE", category="EXPRESS")

    async def test_station_board_and_controller(self) -> None:
        app.dependency_overrides[get_train_search_service] = lambda: self.svc
        try:
            client = TestClient(app)
            r = client.get("/api/v1/search/stations/GC/board?category=LOCAL")
            self.assertEqual(r.status_code, 200)
            body = r.json()
            self.assertEqual(body["stationCode"], "GC")
            self.assertEqual(body["trains"][0]["trainNo"], "95703")
        finally:
            app.dependency_overrides.clear()


if __name__ == "__main__":
    unittest.main()
