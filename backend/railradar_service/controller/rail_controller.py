"""REST Controller for RailRadar & Availability Service (LLD 4)."""

from __future__ import annotations

from datetime import datetime
from functools import lru_cache
from typing import Any, Optional
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Body, Depends, Query

from railradar_service.config.rail_config import RailConfig, get_rail_config
from railradar_service.entity.rail_cache_entity import (
    DemoOverrideRequest,
    EvaluateTripRequest,
    LegInput,
    PnrRequest,
)
from railradar_service.http.http_service_engine import HttpServiceEngine
from railradar_service.repository.impl.dynamo_rail_cache_repository import (
    DynamoRailCacheRepository,
)
from railradar_service.repository.impl.memory_rail_cache_repository import (
    MemoryRailCacheRepository,
)
from railradar_service.repository.interfaces.i_rail_cache_repository import (
    IRailCacheRepository,
)
from railradar_service.service.impl.rail_service_impl import RailServiceImpl
from railradar_service.service.impl.railradar_client_impl import RailRadarClientImpl
from railradar_service.service.interfaces.i_rail_service import IRailService

router = APIRouter()


@lru_cache(maxsize=1)
def _build_cache_repo() -> IRailCacheRepository:
    cfg = get_rail_config()
    if cfg.cache_backend == "memory":
        return MemoryRailCacheRepository()
    return DynamoRailCacheRepository(
        table_name=cfg.dynamodb_rail_cache_table,
        region_name=cfg.aws_region,
    )


def _lookup_trip_from_service3(trip_id: str) -> Optional[EvaluateTripRequest]:
    """Optional loose lookup into Service 3 trip store when running in unified backend."""
    try:
        from journey_gps_service.config.app_config import get_config as get_trip_config
        from journey_gps_service.repository.impl.local_trip_repository import (
            LocalTripRepository,
        )

        trip_cfg = get_trip_config()
        if not trip_cfg.local_mode:
            return None
        repo = LocalTripRepository(trip_cfg.local_trips_file)
        entity = repo.get_trip("local-user", trip_id)
        if not entity:
            return None
        leg1 = LegInput(
            trainNo=entity.leg1.trainNo,
            trainName=entity.leg1.trainName,
            pnr=entity.leg1.pnr,
            platform=entity.leg1.platform,
            fromStation=entity.leg1.fromStation,
            fromCode=entity.leg1.fromCode,
            toStation=entity.leg1.toStation,
            toCode=entity.leg1.toCode,
            scheduledDeparture=entity.leg1.scheduledDeparture,
            scheduledArrival=entity.leg1.scheduledArrival,
            delayMinutes=entity.leg1.delayMinutes,
            onboarded=entity.leg1.onboarded,
        )
        leg2 = None
        if entity.leg2 is not None:
            leg2 = LegInput(
                trainNo=entity.leg2.trainNo,
                trainName=entity.leg2.trainName,
                pnr=entity.leg2.pnr,
                platform=entity.leg2.platform,
                fromStation=entity.leg2.fromStation,
                fromCode=entity.leg2.fromCode,
                toStation=entity.leg2.toStation,
                toCode=entity.leg2.toCode,
                scheduledDeparture=entity.leg2.scheduledDeparture,
                scheduledArrival=entity.leg2.scheduledArrival,
                delayMinutes=entity.leg2.delayMinutes,
                onboarded=entity.leg2.onboarded,
            )
        return EvaluateTripRequest(
            pnr=entity.pnr, walkPace=entity.walkPace, leg1=leg1, leg2=leg2
        )
    except Exception:
        return None


@lru_cache(maxsize=1)
def get_rail_service() -> IRailService:
    cfg = get_rail_config()
    engine = HttpServiceEngine(
        timeout_sec=cfg.railradar_timeout_sec,
        max_retries=cfg.railradar_max_retries,
    )
    client = RailRadarClientImpl(config=cfg, http_engine=engine)
    repo = _build_cache_repo()
    return RailServiceImpl(
        config=cfg,
        railradar_client=client,
        cache_repo=repo,
        trip_lookup=_lookup_trip_from_service3,
    )


def _envelope(data: Any, cfg: RailConfig) -> Any:
    return data.model_dump(exclude_none=True) if hasattr(data, "model_dump") else data


@router.get("/health")
async def health_check(cfg: RailConfig = Depends(get_rail_config)) -> dict[str, Any]:
    return _envelope(
        {"service": "railradar-service", "status": "UP", "cacheBackend": cfg.cache_backend},
        cfg,
    )


@router.post("/api/v1/rail/pnr")
@router.post("/v1/rail/pnr")
async def lookup_pnr(
    body: PnrRequest,
    service: IRailService = Depends(get_rail_service),
    cfg: RailConfig = Depends(get_rail_config),
) -> dict[str, Any]:
    result = await service.lookup_pnr(body.pnr)
    return _envelope(result, cfg)


@router.get("/api/v1/rail/trains/{trainNo}/live")
@router.get("/v1/rail/live/{trainNo}")
async def get_live_train(
    trainNo: str,
    date: Optional[str] = Query(default=None),
    simMode: Optional[str] = Query(default=None),
    service: IRailService = Depends(get_rail_service),
    cfg: RailConfig = Depends(get_rail_config),
) -> dict[str, Any]:
    result = await service.get_live_train_status(trainNo, date=date, sim_mode=simMode)
    return _envelope(result, cfg)


@router.get("/api/v1/rail/trains/{trainNo}/geometry")
async def get_train_geometry(
    trainNo: str,
    to: Optional[str] = Query(default=None),
    service: IRailService = Depends(get_rail_service),
    cfg: RailConfig = Depends(get_rail_config),
) -> dict[str, Any]:
    result = await service.get_route_geometry(trainNo, to_station=to)
    return _envelope(result, cfg)


@router.get("/api/v1/rail/trains/{trainNo}/schedule")
async def get_train_schedule(
    trainNo: str,
    to: Optional[str] = Query(default=None),
    service: IRailService = Depends(get_rail_service),
    cfg: RailConfig = Depends(get_rail_config),
) -> dict[str, Any]:
    result = await service.get_train_schedule(trainNo, to_station=to)
    return _envelope(result, cfg)


@router.get("/api/v1/rail/trains/between")
async def get_trains_between(
    from_station: str = Query(..., alias="from"),
    to_station: str = Query(..., alias="to"),
    afterEpoch: Optional[int] = Query(default=None),
    filter_mode: str = Query(default="ALL", alias="filter"),
    service: IRailService = Depends(get_rail_service),
    cfg: RailConfig = Depends(get_rail_config),
) -> dict[str, Any]:
    result = await service.get_next_trains(
        from_station=from_station,
        to_station=to_station,
        after_epoch=afterEpoch,
        filter_mode=filter_mode,
    )
    return _envelope(result, cfg)


@router.get("/v1/rail/availability")
@router.get("/api/v1/rail/availability")
async def get_availability(
    from_station: str = Query(..., alias="from"),
    to_station: str = Query(..., alias="to"),
    after: Optional[str] = Query(default=None),
    filter_mode: str = Query(default="ALL", alias="filter"),
    service: IRailService = Depends(get_rail_service),
    cfg: RailConfig = Depends(get_rail_config),
) -> dict[str, Any]:
    result = await service.get_next_trains(
        from_station=from_station,
        to_station=to_station,
        after_hhmm=after,
        filter_mode=filter_mode,
    )
    return _envelope(result, cfg)


@router.post("/api/v1/rail/demo-overrides")
async def set_demo_override(
    body: DemoOverrideRequest,
    service: IRailService = Depends(get_rail_service),
    cfg: RailConfig = Depends(get_rail_config),
) -> dict[str, Any]:
    result = await service.set_demo_override(body)
    try:
        evaluated = await service.evaluate_trip(body.tripId)
        return _envelope(evaluated, cfg)
    except Exception:
        return _envelope(result, cfg)


@router.post("/api/v1/trips/{tripId}/evaluate")
async def evaluate_trip(
    tripId: str,
    body: Optional[EvaluateTripRequest] = Body(default=None),
    service: IRailService = Depends(get_rail_service),
    cfg: RailConfig = Depends(get_rail_config),
) -> dict[str, Any]:
    result = await service.evaluate_trip(tripId, body)
    return _envelope(result, cfg)
