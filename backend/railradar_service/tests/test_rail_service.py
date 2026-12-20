"""Unit tests for RailRadar & Availability Service (LLD 4)."""

from __future__ import annotations

import unittest
from datetime import datetime, timedelta
from typing import Any, Optional
from zoneinfo import ZoneInfo

from fastapi.testclient import TestClient

from railradar_service.config.rail_config import RailConfig
from railradar_service.controller.rail_controller import get_rail_service
from railradar_service.entity.rail_cache_entity import EvaluateTripRequest, LegInput
from railradar_service.exception.global_exception_handler import UpstreamRailRadarError
from railradar_service.main import app
from railradar_service.repository.impl.memory_rail_cache_repository import (
    MemoryRailCacheRepository,
)
from railradar_service.service.impl.rail_service_impl import RailServiceImpl
from railradar_service.service.interfaces.i_railradar_client import IRailRadarClient


def _test_config() -> RailConfig:
    return RailConfig(
        railradar_base_url="https://api.railradar.in",
        railradar_api_key_param="",
        railradar_timeout_sec=5.0,
        railradar_max_retries=1,
        cache_backend="memory",
        dynamodb_rail_cache_table="RailCacheTable",
        aws_region="ap-south-1",
        cache_ttl_seconds=30,
        route_cache_ttl_seconds=86400,
        station_cache_ttl_seconds=86400,
        speed_sample_ttl_seconds=1800,
        speed_min_delta_seconds=10.0,
        speed_max_kmh=160.0,
        demo_override_ttl_seconds=3600,
        trip_cache_ttl_seconds=86400,
        default_single_leg_buffer_min=40,
        leg2_poll_window_minutes=60,
        safe_margin_min=15,
        moderate_extra_margin_min=10,
        critical_margin_min=5,
        walk_buffer_solo_min=4,
        walk_buffer_standard_min=8,
        walk_buffer_family_min=15,
        app_timezone="Asia/Kolkata",
        cors_origins=("*",),
        _direct_api_key="test-key",
    )


class _StubRailRadarClient(IRailRadarClient):
    def __init__(self, fail_live: bool = False) -> None:
        self.fail_live = fail_live
        self.live_calls: list[str] = []
        self.live_station_code = "PUNE"
        self.live_station_name = "Pune Jn"
        self.live_status = "running"
        self.last_between_date: Optional[str] = None

    async def get_live_train(
        self, train_no: str, date: Optional[str] = None
    ) -> dict[str, Any]:
        self.live_calls.append(train_no)
        if self.fail_live:
            raise UpstreamRailRadarError("Rate limited", status_code=429)
        return {
            "success": True,
            "data": {
                "trainNumber": train_no,
                "trainName": f"Express {train_no}",
                "startDate": "2026-12-18",
                "status": self.live_status,
                "isLive": True,
                "delayMinutes": 10,
                "lastUpdatedAt": "2026-12-18T12:00:00+05:30",
                "train": {"avgSpeed": 72.5, "source": {"lat": 18.52, "lng": 73.85}},
                "currentLocation": {
                    "stationCode": self.live_station_code,
                    "stationName": self.live_station_name,
                    "platform": "3",
                },
                "nextHalt": {"stationCode": "UBL", "stationName": "Hubballi Jn"},
            },
        }

    async def get_train_route(self, train_no: str) -> dict[str, Any]:
        return {
            "success": True,
            "data": {
                "trainNumber": train_no,
                "format": "geojson",
                "stops": [
                    {"sequence": 1, "code": "CSMT", "name": "Mumbai CSMT", "lat": 18.9398, "lng": 72.8355},
                    {"sequence": 2, "code": "PUNE", "name": "Pune Jn", "lat": 18.5289, "lng": 73.8744},
                    {"sequence": 3, "code": "UBL", "name": "Hubballi Jn", "lat": 15.3458, "lng": 75.1489},
                ],
                "geojson": {
                    "type": "Feature",
                    "geometry": {
                        "type": "LineString",
                        "coordinates": [
                            [72.8355, 18.9398],
                            [73.8744, 18.5289],
                            [75.1489, 15.3458],
                        ],
                    },
                },
            },
        }

    async def get_trains_between(
        self, from_code: str, to_code: str, date: Optional[str] = None
    ) -> dict[str, Any]:
        self.last_between_date = date
        return {
            "success": True,
            "data": {
                "from": {"code": from_code, "name": "Pune Jn"},
                "to": {"code": to_code, "name": "Hubballi Jn"},
                "trains": [
                    {
                        "train": {"number": "17318", "name": "Hubballi Express"},
                        "from": {"code": from_code, "departure": "23:30", "platform": "2"},
                        "to": {"code": to_code, "arrival": "09:15"},
                        "duration": 585,
                        "live": {"type": "running", "delayMinutes": 0},
                    },
                    {
                        "train": {"number": "12780", "name": "Goa Express"},
                        "from": {"code": from_code, "departure": "23:55", "platform": "5"},
                        "to": {"code": to_code, "arrival": "09:45"},
                        "duration": 590,
                        "live": {"type": "delayed", "delayMinutes": 25},
                    },
                ],
            },
        }

    async def search_stations(self, query: str) -> dict[str, Any]:
        q = query.strip().lower()
        mapping = {
            "belapur cbd": [{"code": "BEPR", "name": "Belapur Cbd"}],
            "nerul": [{"code": "NEU", "name": "Nerul"}],
        }
        return {"success": True, "data": mapping.get(q, [])}

    async def get_train_schedule(self, train_no: str) -> dict[str, Any]:
        return {"success": True, "data": {"train": {"name": f"Express {train_no}"}, "route": []}}

    async def get_pnr_status(self, pnr: str) -> dict[str, Any]:
        return {
            "success": True,
            "data": {
                "pnrNumber": pnr,
                "train": {
                    "number": "12952",
                    "name": "Tejas Rajdhani",
                    "source": {"code": "NDLS", "name": "New Delhi"},
                    "destination": {"code": "MMCT", "name": "Mumbai Central"},
                },
                "journeyDate": "2026-12-20",
                "classCode": "2A",
                "quota": "GN",
                "chartStatus": "NOT_PREPARED",
                "chartingStatusMessage": "CHART NOT PREPARED",
                "passengers": [
                    {
                        "passengerNumber": 1,
                        "name": "SENSITIVE PII NAME",
                        "age": 32,
                        "bookingStatus": "A1 12",
                        "currentStatus": "A1 12",
                        "coachId": "A1",
                        "berthNumber": 12,
                        "berthType": "LB",
                        "status": "CNF",
                    }
                ],
            },
        }


class TestRailService(unittest.IsolatedAsyncioTestCase):
    def setUp(self) -> None:
        self.cfg = _test_config()
        self.repo = MemoryRailCacheRepository()
        self.stub = _StubRailRadarClient()
        self.service = RailServiceImpl(self.cfg, self.stub, self.repo)

    async def test_pnr_strips_pii(self) -> None:
        res = await self.service.lookup_pnr("4829104821")
        self.assertEqual(res.pnrNumber, "4829104821")
        dumped = res.model_dump()
        self.assertNotIn("name", dumped["passengers"][0])
        self.assertNotIn("age", dumped["passengers"][0])

    async def test_route_geometry_flips_geojson_lng_lat_to_lat_lon(self) -> None:
        geom = await self.service.get_route_geometry("12952")
        self.assertEqual(geom.currentPosition, (18.5289, 73.8744))
        self.assertEqual(geom.completedCoords[0], (18.9398, 72.8355))
        self.assertEqual(geom.upcomingCoords[-1], (15.3458, 75.1489))

    async def test_live_fallback_on_rate_limit(self) -> None:
        failing_service = RailServiceImpl(
            self.cfg, _StubRailRadarClient(fail_live=True), self.repo
        )
        res = await failing_service.get_live_train_status("12952")
        self.assertEqual(res.dataSource, "FALLBACK_GPS")
        self.assertEqual(res.status, "FALLBACK_GPS")

    async def test_multi_leg_validation_rejects_mismatch_and_past_departure(self) -> None:
        tz = ZoneInfo("Asia/Kolkata")
        now = datetime.now(tz)
        arr = (now + timedelta(hours=2)).strftime("%H:%M")
        dep_before = (now + timedelta(hours=1)).strftime("%H:%M")

        bad_req = EvaluateTripRequest(
            pnr="4829104821",
            leg1=LegInput(
                trainNo="12952",
                fromStation="Mumbai",
                fromCode="CSMT",
                toStation="Pune",
                toCode="PUNE",
                scheduledDeparture="08:00",
                scheduledArrival=arr,
            ),
            leg2=LegInput(
                trainNo="17318",
                fromStation="Pune",
                fromCode="PUNE",
                toStation="Hubballi",
                toCode="UBL",
                scheduledDeparture=dep_before,
                scheduledArrival="23:55",
            ),
        )
        with self.assertRaises(Exception) as ctx:
            await self.service.evaluate_trip("trip-1", bad_req)
        self.assertIn("Leg 2 departure must be after Leg 1 arrival", str(ctx.exception))

    async def test_smart_polling_leg2_outside_60m_is_scheduled(self) -> None:
        tz = ZoneInfo("Asia/Kolkata")
        now = datetime.now(tz)
        leg1_arr = (now + timedelta(hours=2)).isoformat()
        leg2_dep = (now + timedelta(hours=3)).isoformat()
        leg2_arr = (now + timedelta(hours=8)).isoformat()

        req = EvaluateTripRequest(
            pnr="4829104821",
            walkPace="STANDARD",
            leg1=LegInput(
                trainNo="12952",
                fromStation="Mumbai",
                fromCode="CSMT",
                toStation="Pune",
                toCode="PUNE",
                scheduledDeparture=now.isoformat(),
                scheduledArrival=leg1_arr,
            ),
            leg2=LegInput(
                trainNo="17318",
                fromStation="Pune",
                fromCode="PUNE",
                toStation="Hubballi",
                toCode="UBL",
                scheduledDeparture=leg2_dep,
                scheduledArrival=leg2_arr,
            ),
        )
        res = await self.service.evaluate_trip("trip-2", req)
        self.assertEqual(res.leg2PollingStatus, "SCHEDULED")
        self.assertEqual(self.stub.live_calls, ["12952"])
        self.assertEqual(res.riskLevel, "SAFE")

    async def test_controller_envelope_and_ontime_filter(self) -> None:
        app.dependency_overrides[get_rail_service] = lambda: self.service
        try:
            client = TestClient(app)
            resp = client.get(
                "/api/v1/rail/trains/between?from=PUNE&to=UBL&afterEpoch=0&filter=ONTIME"
            )
            self.assertEqual(resp.status_code, 200)
            body = resp.json()
            self.assertEqual(len(body["trains"]), 1)
            self.assertEqual(body["trains"][0]["trainNo"], "17318")
            self.assertNotEqual(self.stub.last_between_date, "1970-01-01")
        finally:
            app.dependency_overrides.clear()

    async def test_next_trains_resolves_station_names(self) -> None:
        res = await self.service.get_next_trains(
            from_station="Belapur CBD", to_station="Nerul", after_epoch=0
        )
        self.assertEqual(res.fromStation, "Pune Jn")  # stub returns Pune Jn name
        self.assertNotEqual(self.stub.last_between_date, "1970-01-01")

    async def test_geometry_updates_when_live_station_moves(self) -> None:
        geom1 = await self.service.get_route_geometry("12952")
        self.assertEqual(geom1.currentPosition, (18.5289, 73.8744))

        # Expire only LIVE cache (static route remains cached for 24h)
        with self.repo._lock:
            keys_to_drop = [k for k in self.repo._store if k.startswith("LIVE:")]
            for k in keys_to_drop:
                del self.repo._store[k]

        self.stub.live_station_code = "UBL"
        self.stub.live_station_name = "Hubballi Jn"
        geom2 = await self.service.get_route_geometry("12952")
        self.assertEqual(geom2.currentPosition, (15.3458, 75.1489))

    async def test_speed_is_zero_when_not_started(self) -> None:
        self.stub.live_status = "not-started"
        live = await self.service.get_live_train_status("99720")
        self.assertEqual(live.avgSpeedKmh, 0.0)


if __name__ == "__main__":
    unittest.main()
