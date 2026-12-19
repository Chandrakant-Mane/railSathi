from typing import List
from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel

from journey_gps_service.config.app_config import AppConfig, get_config
from journey_gps_service.dto.gps_update_dto import (
    AwakeAckRes,
    CreateTripReq,
    GpsUpdateReq,
    GpsUpdateRes,
    TrackingStatusRes,
    UpdateAlarmReq,
    UpdateAlarmRes,
)
from journey_gps_service.entity.trip_entity import JourneyDTO
from journey_gps_service.exception.custom_exception import (
    TripErrorCode,
    TripException,
)
from journey_gps_service.repository.impl.dynamo_trip_repository import (
    DynamoTripRepository,
)
from journey_gps_service.repository.impl.local_trip_repository import (
    LocalTripRepository,
)
from journey_gps_service.repository.interfaces.i_trip_repository import ITripRepository
from journey_gps_service.service.impl.trip_service_impl import TripServiceImpl
from journey_gps_service.service.interfaces.i_trip_service import ITripService

router = APIRouter(prefix="/api/v1/trips", tags=["Journey & Trip CRUD"])
tracking_router = APIRouter(tags=["Journey GPS & Wake-Up Alarm (LLD 3)"])


class DeleteTripRes(BaseModel):
    deleted: bool = True
    tripId: str


def get_trip_repository(config: AppConfig = Depends(get_config)) -> ITripRepository:
    if config.local_mode or not config.dynamodb_trips_table:
        return LocalTripRepository(config.local_trips_file)
    return DynamoTripRepository(config.dynamodb_trips_table, config.aws_region)


def get_trip_service(
    repo: ITripRepository = Depends(get_trip_repository),
    config: AppConfig = Depends(get_config),
) -> ITripService:
    return TripServiceImpl(repository=repo, config=config)


def extract_user_id(request: Request, config: AppConfig) -> str:
    aws_event = request.scope.get("aws.event") or {}
    claims = (
        aws_event.get("requestContext", {})
        .get("authorizer", {})
        .get("jwt", {})
        .get("claims", {})
    )
    if claims.get("sub"):
        return str(claims["sub"])
    if config.local_mode:
        return request.headers.get("X-User-Id", "local-user")
    raise TripException(TripErrorCode.UNAUTHORIZED, "Missing or invalid authentication token.")


@router.get("", response_model=List[JourneyDTO], response_model_exclude_none=True)
def list_trips(
    request: Request,
    config: AppConfig = Depends(get_config),
    trip_service: ITripService = Depends(get_trip_service),
) -> List[JourneyDTO]:
    user_id = extract_user_id(request, config)
    return trip_service.list_trips(user_id)


@router.post("", response_model=JourneyDTO, status_code=201, response_model_exclude_none=True)
def create_trip(
    body: CreateTripReq,
    request: Request,
    config: AppConfig = Depends(get_config),
    trip_service: ITripService = Depends(get_trip_service),
) -> JourneyDTO:
    user_id = extract_user_id(request, config)
    return trip_service.create_trip(user_id, body)


@router.get("/{trip_id}", response_model=JourneyDTO, response_model_exclude_none=True)
def get_trip(
    trip_id: str,
    request: Request,
    config: AppConfig = Depends(get_config),
    trip_service: ITripService = Depends(get_trip_service),
) -> JourneyDTO:
    user_id = extract_user_id(request, config)
    return trip_service.get_trip(user_id, trip_id)


@router.delete("/{trip_id}", response_model=DeleteTripRes)
def delete_trip(
    trip_id: str,
    request: Request,
    config: AppConfig = Depends(get_config),
    trip_service: ITripService = Depends(get_trip_service),
) -> DeleteTripRes:
    user_id = extract_user_id(request, config)
    trip_service.delete_trip(user_id, trip_id)
    return DeleteTripRes(deleted=True, tripId=trip_id)


@router.delete("/{trip_id}/legs/{leg_number}", response_model=DeleteTripRes)
def delete_trip_leg(
    trip_id: str,
    leg_number: int,
    request: Request,
    config: AppConfig = Depends(get_config),
    trip_service: ITripService = Depends(get_trip_service),
) -> DeleteTripRes:
    user_id = extract_user_id(request, config)
    trip_service.delete_leg(user_id, trip_id, leg_number)
    return DeleteTripRes(deleted=True, tripId=trip_id)


@router.patch("/{trip_id}/alarm", response_model=UpdateAlarmRes)
def update_trip_alarm(
    trip_id: str,
    body: UpdateAlarmReq,
    request: Request,
    config: AppConfig = Depends(get_config),
    trip_service: ITripService = Depends(get_trip_service),
) -> UpdateAlarmRes:
    user_id = extract_user_id(request, config)
    return trip_service.update_alarm(user_id, trip_id, body)


@tracking_router.post("/api/v1/tracking/{trip_id}/telemetry", response_model=GpsUpdateRes)
@tracking_router.post("/v1/trips/{trip_id}/gps", response_model=GpsUpdateRes)
def ingest_gps(
    trip_id: str,
    body: GpsUpdateReq,
    request: Request,
    config: AppConfig = Depends(get_config),
    trip_service: ITripService = Depends(get_trip_service),
) -> GpsUpdateRes:
    user_id = extract_user_id(request, config)
    return trip_service.ingest_gps(user_id, trip_id, body)


@tracking_router.post(
    "/api/v1/tracking/{trip_id}/acknowledgements", response_model=AwakeAckRes
)
@tracking_router.post("/v1/trips/{trip_id}/awake", response_model=AwakeAckRes)
def acknowledge_awake(
    trip_id: str,
    request: Request,
    config: AppConfig = Depends(get_config),
    trip_service: ITripService = Depends(get_trip_service),
) -> AwakeAckRes:
    user_id = extract_user_id(request, config)
    return trip_service.acknowledge_awake(user_id, trip_id)


@tracking_router.get("/api/v1/tracking/{trip_id}/status", response_model=TrackingStatusRes)
def get_tracking_status(
    trip_id: str,
    request: Request,
    config: AppConfig = Depends(get_config),
    trip_service: ITripService = Depends(get_trip_service),
) -> TrackingStatusRes:
    user_id = extract_user_id(request, config)
    return trip_service.get_tracking_status(user_id, trip_id)
