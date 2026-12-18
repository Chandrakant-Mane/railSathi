import os
from typing import Any, Dict, Optional

from fastapi import FastAPI, Header, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import ValidationError

from journey_gps_service.config.app_config import AppConfig
from journey_gps_service.dto.gps_update_dto import (
    CreateTripRequestDTO,
    GpsUpdateRequestDTO,
)
from journey_gps_service.entity.trip_entity import TripEntity
from journey_gps_service.exception.global_exception_handler import (
    JourneyServiceError,
    now_ist_iso,
)
from journey_gps_service.repository.impl.dynamo_trip_repository import DynamoTripRepository
from journey_gps_service.repository.interfaces.i_trip_repository import ITripRepository
from journey_gps_service.service.impl.trip_service_impl import TripServiceImpl
from journey_gps_service.tests.test_trip_service import InMemoryTripRepository


def _create_repository(config: AppConfig) -> ITripRepository:
    """Use InMemoryTripRepository when USE_INMEMORY_DB=true for local testing, else DynamoDB."""
    if os.getenv("USE_INMEMORY_DB", "false").lower() == "true":
        repo = InMemoryTripRepository()
        repo.save_trip(
            TripEntity(
                userId="demo-user",
                tripId="trip-csmt-pune-ubl",
                destStation="Pune Junction",
                destLat=18.5289,
                destLng=73.8744,
                bufferType="TIME_15M",
                bufferValue=15.0,
                isAwake=False,
                emergencyContact="+919876543210",
                pnr="4829104821",
                trainNo="12952",
                createdAt=now_ist_iso(),
            )
        )
        return repo
    return DynamoTripRepository(config)


_config = AppConfig.from_env()
_repo = _create_repository(_config)
_service = TripServiceImpl(repository=_repo, config=_config)

app = FastAPI(
    title="RailSaathi — Journey & GPS Tracking Service (LLD 3)",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


def _success(data: Any, status_code: int = 200) -> JSONResponse:
    return JSONResponse(
        status_code=status_code,
        content={
            "success": True,
            "data": data,
            "timestampIst": now_ist_iso(),
        },
    )


def _error(code: str, message: str, status_code: int) -> JSONResponse:
    return JSONResponse(
        status_code=status_code,
        content={
            "success": False,
            "error": {
                "code": code,
                "message": message,
            },
        },
    )


@app.exception_handler(JourneyServiceError)
async def journey_error_handler(_request: Request, exc: JourneyServiceError) -> JSONResponse:
    return _error(exc.code, exc.message, exc.status_code)


@app.exception_handler(ValidationError)
async def validation_error_handler(_request: Request, exc: ValidationError) -> JSONResponse:
    return _error("INVALID_FILE", str(exc), 400)


@app.exception_handler(Exception)
async def generic_error_handler(_request: Request, _exc: Exception) -> JSONResponse:
    return _error("INTERNAL_ERROR", "An unexpected internal error occurred.", 500)


def _resolve_user(x_user_id: Optional[str], body_user_id: Optional[str] = None) -> str:
    return x_user_id or body_user_id or "demo-user"


@app.get("/health")
def health() -> JSONResponse:
    return _success({"status": "ok", "service": "journey_gps_service"})


@app.post("/api/v1/trips")
@app.post("/v1/trips")
def create_trip(
    payload: CreateTripRequestDTO,
    x_user_id: Optional[str] = Header(default=None),
) -> JSONResponse:
    user_id = _resolve_user(x_user_id, payload.userId)
    data = _service.create_trip(user_id, payload)
    return _success(data, status_code=201)


@app.get("/api/v1/trips")
@app.get("/v1/trips")
def list_trips(
    x_user_id: Optional[str] = Header(default=None),
    userId: Optional[str] = None,
) -> JSONResponse:
    user_id = _resolve_user(x_user_id, userId)
    data = _service.list_trips(user_id)
    return _success(data, status_code=200)


@app.get("/api/v1/trips/{trip_id}")
@app.get("/v1/trips/{trip_id}")
def get_trip(
    trip_id: str,
    x_user_id: Optional[str] = Header(default=None),
    userId: Optional[str] = None,
) -> JSONResponse:
    user_id = _resolve_user(x_user_id, userId)
    data = _service.get_trip(user_id, trip_id)
    return _success(data, status_code=200)


@app.post("/api/v1/tracking/{trip_id}/telemetry")
@app.post("/v1/trips/{trip_id}/gps")
def ingest_gps(
    trip_id: str,
    payload: GpsUpdateRequestDTO,
    x_user_id: Optional[str] = Header(default=None),
) -> JSONResponse:
    user_id = _resolve_user(x_user_id, payload.userId)
    res = _service.ingest_gps(user_id, trip_id, payload)
    return _success(res.model_dump(), status_code=200)


@app.post("/api/v1/tracking/{trip_id}/acknowledgements")
@app.post("/v1/trips/{trip_id}/awake")
def acknowledge_awake(
    trip_id: str,
    body: Optional[Dict[str, Any]] = None,
    x_user_id: Optional[str] = Header(default=None),
) -> JSONResponse:
    user_id = _resolve_user(x_user_id, (body or {}).get("userId"))
    data = _service.acknowledge_awake(user_id, trip_id)
    return _success(data, status_code=200)
