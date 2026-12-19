import json
from datetime import datetime, timedelta, timezone
from typing import Dict, List, Optional, Tuple
from unittest.mock import MagicMock

from journey_gps_service.config.app_config import AppConfig
from journey_gps_service.dto.gps_update_dto import (
    CreateTripReq,
    GpsUpdateReq,
    TicketInput,
)
from journey_gps_service.entity.trip_entity import TripEntity
from journey_gps_service.repository.interfaces.i_trip_repository import ITripRepository
from journey_gps_service.service.impl.trip_service_impl import TripServiceImpl

IST = timezone(timedelta(hours=5, minutes=30))


class InMemoryTripRepo(ITripRepository):
    def __init__(self) -> None:
        self._store: Dict[Tuple[str, str], TripEntity] = {}

    def save(self, entity: TripEntity) -> TripEntity:
        self._store[(entity.userId, entity.tripId)] = entity
        return entity

    def find_by_user(self, user_id: str) -> List[TripEntity]:
        return [e for (uid, _), e in self._store.items() if uid == user_id]

    def find_by_id(self, user_id: str, trip_id: str) -> Optional[TripEntity]:
        return self._store.get((user_id, trip_id))

    def delete(self, user_id: str, trip_id: str) -> None:
        self._store.pop((user_id, trip_id), None)


def _make_service() -> Tuple[TripServiceImpl, MagicMock]:
    cfg = AppConfig(
        local_mode=True,
        gps_stale_threshold_mins=10,
        dead_reckoning_early_mins=10,
        alarm_escalation_seconds=120,
        gps_poor_accuracy_m=500.0,
        sns_emergency_topic_arn="arn:aws:sns:ap-south-1:123456789012:EmergencyTopic",
    )
    sns = MagicMock()
    return TripServiceImpl(repository=InMemoryTripRepo(), config=cfg, sns_client=sns), sns


def test_gps_alarm_with_custom_wake_lead_min_and_ack() -> None:
    svc, _ = _make_service()
    created = svc.create_trip(
        "user-1",
        CreateTripReq(
            ticket=TicketInput(trainNo="12952", fromStation="CSMT", toStation="Pune", pnr="4829104821"),
            wakeLeadMin=25,
        ),
    )
    assert created.wakeLeadMin == 25

    res = svc.ingest_gps(
        "user-1",
        created.tripId,
        GpsUpdateReq(lat=18.7088, lon=73.8744, speedKmh=60.0),
    )
    assert res.mode.value == "GPS"
    assert res.etaMins is not None and res.etaMins <= 25.0
    assert res.triggerAlarm is True

    ack = svc.acknowledge_awake("user-1", created.tripId)
    assert ack.isAwake is True
    assert ack.escalationCancelled is True


def test_dead_reckoning_and_sns_escalation() -> None:
    svc, sns = _make_service()
    created = svc.create_trip(
        "user-1",
        CreateTripReq(
            ticket=TicketInput(trainNo="12952", fromStation="CSMT", toStation="Pune"),
            wakeLeadMin=15,
            emergencyContact="+919876543210",
        ),
    )
    t0 = datetime(2026, 12, 19, 6, 0, tzinfo=IST)
    res1 = svc.ingest_gps(
        "user-1",
        created.tripId,
        GpsUpdateReq(lat=18.6188, lon=73.8744, speedKmh=60.0, accuracyMeters=800.0, timestamp=t0.isoformat()),
        now_dt=t0,
    )
    assert res1.mode.value == "DEAD_RECKONING"
    assert res1.triggerAlarm is True
    sns.publish.assert_not_called()

    t1 = t0 + timedelta(seconds=130)
    res2 = svc.ingest_gps(
        "user-1",
        created.tripId,
        GpsUpdateReq(lat=18.6000, lon=73.8744, speedKmh=60.0, timestamp=t1.isoformat()),
        now_dt=t1,
    )
    assert res2.escalationTriggered is True
    sns.publish.assert_called_once()
    msg = json.loads(sns.publish.call_args.kwargs["Message"])
    assert msg["eventType"] == "WAKEUP_ESCALATION"
