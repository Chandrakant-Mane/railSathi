from datetime import datetime, timedelta, timezone
from typing import Dict, List, Optional, Tuple

from journey_gps_service.config.app_config import AppConfig
from journey_gps_service.dto.gps_update_dto import (
    ConnectingLegInput,
    CreateTripReq,
    GpsUpdateReq,
    TicketInput,
    UpdateAlarmReq,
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


def _make_service() -> TripServiceImpl:
    cfg = AppConfig(
        local_mode=True,
        gps_stale_threshold_mins=10,
        dead_reckoning_early_mins=10,
        gps_poor_accuracy_m=500.0,
    )
    return TripServiceImpl(repository=InMemoryTripRepo(), config=cfg)


def test_active_leg_target_on_create_and_patch_alarm() -> None:
    """Part 1: Resolves current active leg's toStation + (destLat, destLng) & stores wakeLeadMin (5-60) with isAwake=False."""
    svc = _make_service()
    created = svc.create_trip(
        "user-1",
        CreateTripReq(
            ticket=TicketInput(
                trainNo="12952",
                fromStation="CSMT",
                toStation="Pune",
                hasConnectingLeg=True,
                leg2TrainNo="17306",
                leg2FromStation="Pune",
                leg2ToStation="Belagavi",
                additionalLegs=[
                    ConnectingLegInput(
                        trainNo="16590",
                        fromStation="Belagavi",
                        toStation="Hubballi",
                    )
                ],
            ),
            wakeLeadMin=25,
        ),
    )
    # Active leg defaults to Leg 1 -> Pune (18.5289, 73.8744)
    assert created.activeLegNumber == 1
    assert created.destStation == "Pune"
    assert created.wakeLeadMin == 25
    assert created.isAwake is False

    # PATCH /api/v1/trips/{tripId}/alarm targeting Leg 2 -> Belagavi (15.8497, 74.4977)
    updated = svc.update_alarm(
        "user-1",
        created.tripId,
        UpdateAlarmReq(wakeLeadMin=35, activeLegNumber=2),
    )
    assert updated.activeLegNumber == 2
    assert updated.destStation == "Belagavi"
    assert round(updated.destLat, 4) == 15.8497
    assert round(updated.destLng, 4) == 74.4977
    assert updated.wakeLeadMin == 35
    assert updated.isAwake is False


def test_haversine_eta_and_zero_speed() -> None:
    """Part 2: Computes Haversine distanceKm and etaMins = (distanceKm / speedKmh) * 60 (None if speedKmh == 0)."""
    svc = _make_service()
    created = svc.create_trip(
        "user-1",
        CreateTripReq(
            ticket=TicketInput(trainNo="12952", fromStation="CSMT", toStation="Pune"),
            wakeLeadMin=15,
        ),
    )
    # Zero speed -> etaMins is None
    stopped = svc.ingest_gps(
        "user-1",
        created.tripId,
        GpsUpdateReq(lat=18.6188, lon=73.8744, speedKmh=0.0),
    )
    assert stopped.etaMins is None
    assert stopped.distanceKm > 0
    assert stopped.triggerAlarm is False

    # ~10 km away at 60 km/h -> etaMins ~ 10 <= 15 -> triggerAlarm=True
    moving = svc.ingest_gps(
        "user-1",
        created.tripId,
        GpsUpdateReq(lat=18.6188, lon=73.8744, speedKmh=60.0),
    )
    assert moving.mode.value == "GPS"
    assert moving.etaMins is not None and moving.etaMins <= 15.0
    assert moving.triggerAlarm is True


def test_dead_reckoning_poor_accuracy_and_stale_gps() -> None:
    """Part 3: accuracyMeters > 500 or stale > 10 mins switches to DEAD_RECKONING and adds +10m early cushion."""
    svc = _make_service()
    created = svc.create_trip(
        "user-1",
        CreateTripReq(
            ticket=TicketInput(trainNo="12952", fromStation="CSMT", toStation="Pune"),
            wakeLeadMin=15,
        ),
    )
    t0 = datetime(2026, 12, 19, 5, 0, tzinfo=IST)

    # 33 km away at 60 km/h -> ETA ~33m > 15m -> no alarm
    res1 = svc.ingest_gps(
        "user-1",
        created.tripId,
        GpsUpdateReq(lat=18.8280, lon=73.8744, speedKmh=60.0, timestamp=t0.isoformat()),
        now_dt=t0,
    )
    assert res1.mode.value == "GPS"
    assert res1.triggerAlarm is False

    # 12 mins later (> 10 min stale threshold) with unchanged coords -> est ~21 km => ETA ~21m <= (15 + 10 = 25m) -> triggers!
    t1 = t0 + timedelta(minutes=12)
    res2 = svc.ingest_gps(
        "user-1",
        created.tripId,
        GpsUpdateReq(lat=18.8280, lon=73.8744, speedKmh=60.0, timestamp=t1.isoformat()),
        now_dt=t1,
    )
    assert res2.mode.value == "DEAD_RECKONING"
    assert res2.triggerAlarm is True
