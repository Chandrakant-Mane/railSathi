import json
from datetime import datetime, timedelta, timezone
from typing import Dict, List, Optional, Tuple
from unittest.mock import MagicMock

import pytest

from journey_gps_service.config.app_config import AppConfig
from journey_gps_service.controller.trip_controller import lambda_handler
from journey_gps_service.dto.gps_update_dto import CreateTripRequestDTO, GpsUpdateRequestDTO
from journey_gps_service.entity.trip_entity import TripEntity
from journey_gps_service.repository.interfaces.i_trip_repository import ITripRepository
from journey_gps_service.service.helper.haversine_helper import haversine_distance_km
from journey_gps_service.service.impl.trip_service_impl import TripServiceImpl

IST = timezone(timedelta(hours=5, minutes=30))


class InMemoryTripRepository(ITripRepository):
    """In-memory TripsTable stub for unit & integration testing."""

    def __init__(self) -> None:
        self.store: Dict[Tuple[str, str], TripEntity] = {}

    def save_trip(self, trip: TripEntity) -> TripEntity:
        self.store[(trip.userId, trip.tripId)] = trip
        return trip

    def get_trip(self, user_id: str, trip_id: str) -> Optional[TripEntity]:
        return self.store.get((user_id, trip_id))

    def list_trips(self, user_id: str) -> List[TripEntity]:
        return [t for (uid, _), t in self.store.items() if uid == user_id]

    def update_trip(self, trip: TripEntity) -> TripEntity:
        self.store[(trip.userId, trip.tripId)] = trip
        return trip


@pytest.fixture
def config() -> AppConfig:
    return AppConfig(
        aws_region="ap-south-1",
        dynamodb_trips_table="TripsTable",
        gps_stale_threshold_mins=10,
        dead_reckoning_early_mins=10,
        alarm_escalation_seconds=120,
        gps_poor_accuracy_m=500.0,
        sns_emergency_topic_arn="arn:aws:sns:ap-south-1:123456789012:EmergencyTopic",
    )


@pytest.fixture
def repo() -> InMemoryTripRepository:
    return InMemoryTripRepository()


@pytest.fixture
def sns_mock() -> MagicMock:
    return MagicMock()


@pytest.fixture
def service(repo: InMemoryTripRepository, config: AppConfig, sns_mock: MagicMock) -> TripServiceImpl:
    return TripServiceImpl(repository=repo, config=config, sns_client=sns_mock)


def _api_event(method: str, path: str, body: Optional[dict] = None, user_id: str = "user-123") -> dict:
    return {
        "rawPath": path,
        "requestContext": {
            "http": {"method": method},
            "authorizer": {"jwt": {"claims": {"sub": user_id}}},
        },
        "body": json.dumps(body) if body is not None else None,
    }


def test_it01_create_trip_and_initial_state(service: TripServiceImpl, repo: InMemoryTripRepository) -> None:
    """IT-01: POST /v1/trips stores tripId and initializes isAwake=False."""
    event = _api_event(
        "POST",
        "/v1/trips",
        {
            "destStation": "Pune",
            "destLat": 18.5289,
            "destLng": 73.8744,
            "bufferType": "TIME_15M",
            "bufferValue": 15,
            "emergencyContact": "+919876543210",
            "pnr": "4829104821",
            "trainNo": "12952",
            "needCab": True,
            "dropoffAddress": "Powai, Mumbai",
        },
    )
    resp = lambda_handler(event, service=service)
    assert resp["statusCode"] == 201
    payload = json.loads(resp["body"])
    assert payload["success"] is True
    assert "timestampIst" in payload
    trip_id = payload["data"]["tripId"]
    assert trip_id.startswith("trip_")
    assert payload["data"]["isAwake"] is False

    stored = repo.get_trip("user-123", trip_id)
    assert stored is not None
    assert stored.isAwake is False
    assert stored.destStation == "Pune"


def test_gps_trigger_alarm_and_awake_acknowledgement(
    service: TripServiceImpl, repo: InMemoryTripRepository
) -> None:
    """Workflow 1: Live GPS within 15m ETA triggers alarm; /api/v1/tracking/{tripId}/acknowledgements sets isAwake=True."""
    created = service.create_trip(
        "user-123",
        CreateTripRequestDTO(
            destStation="Pune",
            destLat=18.5289,
            destLng=73.8744,
            bufferType="TIME_15M",
            bufferValue=15,
            emergencyContact="+919876543210",
        ),
    )
    trip_id = created["tripId"]

    # ~10 km away at 60 km/h => ETA = ~10 mins <= 15 mins
    gps_event = _api_event(
        "POST",
        f"/api/v1/tracking/{trip_id}/telemetry",
        {
            "lat": 18.6188,
            "lon": 73.8744,
            "speedKmh": 60.0,
            "accuracyMeters": 15.0,
            "capturedAtEpoch": int(datetime(2026, 12, 18, 6, 0, tzinfo=IST).timestamp()),
        },
    )
    resp = lambda_handler(gps_event, service=service)
    assert resp["statusCode"] == 200
    data = json.loads(resp["body"])["data"]
    assert data["mode"] == "GPS"
    assert data["etaMins"] <= 15.0
    assert data["triggerAlarm"] is True

    ack_event = _api_event("POST", f"/api/v1/tracking/{trip_id}/acknowledgements", {"acknowledged": True})
    ack_resp = lambda_handler(ack_event, service=service)
    assert ack_resp["statusCode"] == 200
    ack_data = json.loads(ack_resp["body"])["data"]
    assert ack_data["isAwake"] is True
    assert ack_data["escalationCancelled"] is True
    assert repo.get_trip("user-123", trip_id).isAwake is True


def test_dead_reckoning_on_stale_gps_and_early_alarm(service: TripServiceImpl) -> None:
    """Dead-reckoning activates after GPS_STALE_THRESHOLD_MINS (10m) and triggers alarm 10m early."""
    created = service.create_trip(
        "user-123",
        CreateTripRequestDTO(
            destStation="Pune",
            destLat=18.5289,
            destLng=73.8744,
            bufferType="TIME_15M",
            bufferValue=15,
            emergencyContact="+919876543210",
        ),
    )
    trip_id = created["tripId"]
    t0 = datetime(2026, 12, 18, 5, 0, tzinfo=IST)

    # First ping: ~33 km away at 60 km/h -> ETA ~33m (no alarm)
    res1 = service.ingest_gps(
        "user-123",
        trip_id,
        GpsUpdateRequestDTO(lat=18.8280, lng=73.8744, speedKmh=60.0, timestamp=t0.isoformat()),
        now_dt=t0,
    )
    assert res1.mode.value == "GPS"
    assert res1.triggerAlarm is False

    # Second ping 12 mins later (> 10 min threshold) with stale/unchanged coords -> dead-reckoning estimates ~21 km left
    # At 60 km/h => ETA ~21 mins <= (15 + 10 = 25 mins) => triggers alarm early!
    t1 = t0 + timedelta(minutes=12)
    res2 = service.ingest_gps(
        "user-123",
        trip_id,
        GpsUpdateRequestDTO(lat=18.8280, lng=73.8744, speedKmh=60.0, timestamp=t1.isoformat()),
        now_dt=t1,
    )
    assert res2.mode.value == "DEAD_RECKONING"
    assert res2.distanceKm < 25.0
    assert res2.triggerAlarm is True


def test_sns_escalation_after_alarm_timeout(service: TripServiceImpl, sns_mock: MagicMock) -> None:
    """SNS WAKEUP_ESCALATION fires if isAwake=False and >120s elapsed since alarmTriggeredAt."""
    created = service.create_trip(
        "user-123",
        CreateTripRequestDTO(
            destStation="Pune",
            destLat=18.5289,
            destLng=73.8744,
            bufferType="DIST_2KM",
            bufferValue=2.0,
            emergencyContact="+919876543210",
        ),
    )
    trip_id = created["tripId"]
    t0 = datetime(2026, 12, 18, 6, 0, tzinfo=IST)

    # 1.5 km away -> triggers alarm
    res1 = service.ingest_gps(
        "user-123",
        trip_id,
        GpsUpdateRequestDTO(lat=18.5424, lng=73.8744, speedKmh=40.0, timestamp=t0.isoformat()),
        now_dt=t0,
    )
    assert res1.triggerAlarm is True
    assert res1.escalationTriggered is False
    sns_mock.publish.assert_not_called()

    # 130 seconds later, still asleep -> publishes WAKEUP_ESCALATION to SNS
    t1 = t0 + timedelta(seconds=130)
    res2 = service.ingest_gps(
        "user-123",
        trip_id,
        GpsUpdateRequestDTO(lat=18.5350, lng=73.8744, speedKmh=20.0, timestamp=t1.isoformat()),
        now_dt=t1,
    )
    assert res2.escalationTriggered is True
    sns_mock.publish.assert_called_once()
    sns_payload = json.loads(sns_mock.publish.call_args.kwargs["Message"])
    assert sns_payload == {
        "eventType": "WAKEUP_ESCALATION",
        "userId": "user-123",
        "tripId": trip_id,
        "destStation": "Pune",
        "emergencyContact": "+919876543210",
    }


def test_outer_signal_zero_speed_handling(service: TripServiceImpl) -> None:
    """IT-02 prerequisite: speedKmh=0 returns etaMins=None without crashing."""
    created = service.create_trip(
        "user-123",
        CreateTripRequestDTO(
            destStation="Pune",
            destLat=18.5289,
            destLng=73.8744,
            bufferType="TIME_15M",
            bufferValue=15,
            emergencyContact="+919876543210",
        ),
    )
    res = service.ingest_gps(
        "user-123",
        created["tripId"],
        GpsUpdateRequestDTO(lat=18.5600, lng=73.8744, speedKmh=0.0),
    )
    assert res.etaMins is None
    assert res.distanceKm == haversine_distance_km(18.5600, 73.8744, 18.5289, 73.8744)
    assert res.triggerAlarm is False


def test_millisecond_epoch_telemetry_handling(service: TripServiceImpl) -> None:
    """Browser Date.now() sends capturedAtEpoch in milliseconds; verify no OSError on Windows."""
    created = service.create_trip(
        "user-123",
        CreateTripRequestDTO(
            destStation="Pune",
            destLat=18.5289,
            destLng=73.8744,
            bufferType="TIME_15M",
            bufferValue=15,
            emergencyContact="+919876543210",
        ),
    )
    res = service.ingest_gps(
        "user-123",
        created["tripId"],
        GpsUpdateRequestDTO(lat=18.5600, lon=73.8744, speedKmh=50.0, capturedAtEpoch=1797576000000),
    )
    assert res.mode.value == "GPS"
    assert res.etaMins is not None


def test_custom_wake_lead_min_triggers_alarm(service: TripServiceImpl) -> None:
    """User-configured wakeLeadMin=30 sets bufferValue=30 and triggers alarm at ~25 mins ETA."""
    created = service.create_trip(
        "user-123",
        CreateTripRequestDTO(
            ticket={"trainNo": "12952", "toStation": "Pune", "pnr": "4829104821"},
            wakeLeadMin=30,
        ),
    )
    assert created["bufferValue"] == 30.0
    # ~25 km away at 60 km/h => ETA ~25m <= 30m => triggerAlarm=True
    res = service.ingest_gps(
        "user-123",
        created["tripId"],
        GpsUpdateRequestDTO(lat=18.7537, lon=73.8744, speedKmh=60.0),
    )
    assert res.etaMins is not None and res.etaMins <= 30.0
    assert res.triggerAlarm is True
