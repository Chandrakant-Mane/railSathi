import os
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, FastAPI, Header, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import ValidationError

from tdr_alert_service.config.app_config import AppConfig
from tdr_alert_service.dto.tdr_proof_dto import (
    MarkAlertsReadRequestDTO,
    TdrEvaluateRequestDTO,
)
from tdr_alert_service.entity.alert_entity import AlertEntity
from tdr_alert_service.exception.global_exception_handler import (
    TdrServiceError,
    now_ist_iso,
)
from tdr_alert_service.repository.impl.dynamo_alert_repository import DynamoAlertRepository
from tdr_alert_service.repository.interfaces.i_alert_repository import IAlertRepository
from tdr_alert_service.service.impl.tdr_service_impl import TdrServiceImpl


class InMemoryAlertRepository(IAlertRepository):
    """In-memory AlertsTable implementation for local testing without AWS DynamoDB."""

    def __init__(self) -> None:
        self._store: Dict[str, List[AlertEntity]] = {}

    def save_alert(self, alert: AlertEntity) -> AlertEntity:
        items = self._store.setdefault(alert.userId, [])
        for idx, existing in enumerate(items):
            if existing.alertId == alert.alertId:
                items[idx] = alert
                return alert
        items.append(alert)
        return alert

    def get_alert(self, user_id: str, alert_id: str) -> Optional[AlertEntity]:
        for alert in self._store.get(user_id, []):
            if alert.alertId == alert_id:
                return alert
        return None

    def list_alerts(self, user_id: str) -> List[AlertEntity]:
        return list(self._store.get(user_id, []))

    def mark_alerts_read(self, user_id: str, alert_ids: List[str]) -> List[AlertEntity]:
        updated: List[AlertEntity] = []
        id_set = set(alert_ids)
        for alert in self._store.get(user_id, []):
            if alert.alertId in id_set:
                alert.read = True
                updated.append(alert)
        return updated


def _create_repository(config: AppConfig) -> IAlertRepository:
    if os.getenv("USE_INMEMORY_DB", "false").lower() == "true":
        repo = InMemoryAlertRepository()
        repo.save_alert(
            AlertEntity(
                userId="demo-user",
                alertId="alert_demo_tdr_01",
                pnr="4829104821",
                tripId="trip-csmt-pune-ubl",
                trainNo="12952",
                missed=True,
                deadlineIst="18:15",
                reason="Train Late Running / Missed Connection",
                copyProof=(
                    "TDR Proof | PNR: 4829104821 | Train 12952 (+50m late) "
                    "arrived 15:15 IST at Pune after connecting train departure 15:00 IST. "
                    "Reason: Train Late Running / Missed Connection. File TDR before 18:15 IST."
                ),
                leg1ArrivalIst="15:15",
                leg2DepIst="15:00",
                read=False,
                headline="Missed Connection — File TDR before 18:15 IST",
                leg1Label="Train 12952 Arrival",
                leg1Value="15:15 IST (+50m late)",
                leg2Label="Leg 2 17306 Dep",
                leg2Value="15:00 IST",
                platform="PF 4",
                tone="error",
                createdAt=now_ist_iso(),
            )
        )
        return repo
    return DynamoAlertRepository(config)


_config = AppConfig.from_env()
_repo = _create_repository(_config)
_service = TdrServiceImpl(repository=_repo, config=_config)

router = APIRouter(tags=["TDR & Alerts (LLD 5)"])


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


def _resolve_user(x_user_id: Optional[str], body_user_id: Optional[str] = None) -> str:
    return x_user_id or body_user_id or "demo-user"


@router.post("/v1/tdr/evaluate")
@router.post("/api/v1/tdr/evaluate")
def evaluate_tdr(
    payload: TdrEvaluateRequestDTO,
    x_user_id: Optional[str] = Header(default=None),
) -> JSONResponse:
    user_id = _resolve_user(x_user_id, payload.userId)
    res = _service.evaluate_tdr(user_id, payload)
    return _success(res.model_dump(), status_code=200)


@router.post("/api/v1/trips/{trip_id}/tdr")
@router.post("/v1/trips/{trip_id}/tdr")
def evaluate_trip_tdr(
    trip_id: str,
    payload: TdrEvaluateRequestDTO,
    x_user_id: Optional[str] = Header(default=None),
) -> JSONResponse:
    user_id = _resolve_user(x_user_id, payload.userId)
    payload.tripId = trip_id
    res = _service.evaluate_tdr(user_id, payload)
    return _success(res.model_dump(), status_code=200)


@router.get("/api/v1/trips/{trip_id}/tdr")
@router.get("/v1/trips/{trip_id}/tdr")
def get_trip_tdr(
    trip_id: str,
    x_user_id: Optional[str] = Header(default=None),
    userId: Optional[str] = None,
) -> JSONResponse:
    user_id = _resolve_user(x_user_id, userId)
    packet = _service.get_tdr_packet(user_id, trip_id)
    return _success(packet, status_code=200)


@router.get("/v1/alerts")
@router.get("/api/v1/alerts")
def list_alerts(
    x_user_id: Optional[str] = Header(default=None),
    userId: Optional[str] = None,
) -> JSONResponse:
    user_id = _resolve_user(x_user_id, userId)
    return _success(_service.list_alerts(user_id), status_code=200)


@router.get("/api/v1/notifications")
@router.get("/v1/notifications")
def get_notifications(
    x_user_id: Optional[str] = Header(default=None),
    userId: Optional[str] = None,
) -> JSONResponse:
    user_id = _resolve_user(x_user_id, userId)
    return _success(_service.get_notifications_timeline(user_id), status_code=200)


@router.post("/api/v1/notifications/read")
@router.patch("/api/v1/notifications/read")
@router.post("/v1/notifications/read")
@router.patch("/v1/notifications/read")
def mark_notifications_read(
    payload: MarkAlertsReadRequestDTO,
    x_user_id: Optional[str] = Header(default=None),
) -> JSONResponse:
    user_id = _resolve_user(x_user_id, payload.userId)
    return _success(_service.mark_alerts_read(user_id, payload), status_code=200)


app = FastAPI(
    title="RailSaathi — TDR & Alert Service (LLD 5)",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(TdrServiceError)
async def tdr_error_handler(_request: Request, exc: TdrServiceError) -> JSONResponse:
    return _error(exc.code, exc.message, exc.status_code)


@app.exception_handler(ValidationError)
async def validation_error_handler(_request: Request, exc: ValidationError) -> JSONResponse:
    return _error("INVALID_FILE", str(exc), 400)


@app.exception_handler(Exception)
async def generic_error_handler(_request: Request, _exc: Exception) -> JSONResponse:
    return _error("INTERNAL_ERROR", "An unexpected internal error occurred.", 500)


@app.get("/health")
def health() -> JSONResponse:
    return _success({"status": "ok", "service": "tdr_alert_service"})


app.include_router(router)
