from datetime import date, timedelta
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from journey_gps_service.app import create_app
from journey_gps_service.config.app_config import AppConfig, get_config
from journey_gps_service.controller.trip_controller import get_trip_repository, get_trip_service
from journey_gps_service.repository.impl.local_trip_repository import LocalTripRepository
from journey_gps_service.service.impl.trip_service_impl import TripServiceImpl


@pytest.fixture()
def local_cfg(tmp_path: Path) -> AppConfig:
    return AppConfig(
        app_env="local",
        local_mode=True,
        local_trips_file=str(tmp_path / "trips.json"),
    )


def _make_client(cfg: AppConfig) -> tuple[TestClient, LocalTripRepository]:
    app = create_app()
    repo = LocalTripRepository(cfg.local_trips_file)
    svc = TripServiceImpl(repository=repo)
    app.dependency_overrides[get_config] = lambda: cfg
    app.dependency_overrides[get_trip_repository] = lambda: repo
    app.dependency_overrides[get_trip_service] = lambda: svc
    return TestClient(app), repo


def test_create_list_get_delete_multi_leg_trip(local_cfg: AppConfig) -> None:
    client, repo = _make_client(local_cfg)
    future_date = (date.today() + timedelta(days=5)).strftime("%d-%b-%Y")

    res = client.post(
        "/api/v1/trips",
        json={
            "walkPace": "STANDARD",
            "ticket": {
                "trainNo": "11030",
                "trainName": "KOYNA EXPRESS",
                "pnr": "8320582208",
                "fromStation": "BHILAVDI (BVQ)",
                "departureTime": f"09:55 {future_date}",
                "toStation": "PUNE JN (PUNE)",
                "arrivalTime": f"15:45 {future_date}",
                "hasConnectingLeg": True,
                "leg2TrainNo": "22223",
                "leg2TrainName": "SNSI VANDEBHARAT",
                "leg2FromStation": "THANE (TNA)",
                "leg2DepartureTime": f"18:00 {future_date}",
                "leg2ToStation": "NASHIK ROAD (NK)",
                "leg2ArrivalTime": f"20:05 {future_date}",
                "additionalLegs": [
                    {
                        "trainNo": "12110",
                        "trainName": "PANCHAVATI EXP",
                        "fromStation": "NASHIK ROAD (NK)",
                        "departureTime": f"21:00 {future_date}",
                        "toStation": "CSMT",
                        "arrivalTime": f"23:55 {future_date}",
                    }
                ],
            },
        },
    )
    assert res.status_code == 201
    created = res.json()
    trip_id = created["tripId"]
    assert created["leg1"]["fromCode"] == "BVQ"
    assert created["leg2"]["trainNo"] == "22223"
    assert len(created["additionalLegs"]) == 1

    listed = client.get("/api/v1/trips")
    assert listed.status_code == 200
    assert len(listed.json()) == 1

    detail = client.get(f"/api/v1/trips/{trip_id}")
    assert detail.status_code == 200
    assert detail.json()["tripId"] == trip_id

    # Delete only Leg 2 -> Leg 1 and Leg 3 (renumbered to Leg 2) remain
    del_leg = client.delete(f"/api/v1/trips/{trip_id}/legs/2")
    assert del_leg.status_code == 200
    after_leg_del = client.get(f"/api/v1/trips/{trip_id}").json()
    assert after_leg_del["leg1"]["trainNo"] == "11030"
    assert after_leg_del["leg2"]["trainNo"] == "12110"
    assert after_leg_del["additionalLegs"] == []

    deleted = client.delete(f"/api/v1/trips/{trip_id}")
    assert deleted.status_code == 200
    assert repo.find_by_id("local-user", trip_id) is None


def test_trip_auto_deleted_two_days_after_journey(local_cfg: AppConfig) -> None:
    client, repo = _make_client(local_cfg)
    old_date = (date.today() - timedelta(days=2)).strftime("%d-%b-%Y")

    res = client.post(
        "/api/v1/trips",
        json={
            "walkPace": "STANDARD",
            "ticket": {
                "trainNo": "12952",
                "trainName": "MUMBAI RAJDHANI",
                "pnr": "4829104821",
                "fromStation": "CSMT",
                "departureTime": f"16:35 {old_date}",
                "toStation": "PUNE",
                "arrivalTime": f"19:50 {old_date}",
            },
        },
    )
    assert res.status_code == 201
    trip_id = res.json()["tripId"]

    listed = client.get("/api/v1/trips")
    assert listed.status_code == 200
    assert listed.json() == []
    assert repo.find_by_id("local-user", trip_id) is None
