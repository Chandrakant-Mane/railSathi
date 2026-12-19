from datetime import date, datetime
from typing import Dict, List, Set, Tuple
from zoneinfo import ZoneInfo
from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel

from pass_vault_service.config.aws_config import AWSConfig, get_config
from pass_vault_service.dto.pass_dto import PassDTO, ProfileSummaryDTO
from pass_vault_service.exception.custom_exception import (
    PassVaultErrorCode,
    PassVaultException,
)
from pass_vault_service.pojo.req.create_pass_req import CreatePassReq
from pass_vault_service.pojo.res.pass_res import DeletePassRes, PassRes
from pass_vault_service.repository.impl.dynamo_pass_repository import (
    DynamoPassRepository,
)
from pass_vault_service.repository.impl.local_pass_repository import (
    LocalPassRepository,
)
from pass_vault_service.repository.interfaces.i_pass_repository import IPassRepository
from pass_vault_service.service.helper.scheduler_helper import SchedulerHelper
from pass_vault_service.service.impl.pass_service_impl import PassServiceImpl
from pass_vault_service.service.interfaces.i_pass_service import IPassService

router = APIRouter(prefix="/api/v1/users/me", tags=["Pass Vault & Reminders"])
notifications_router = APIRouter(prefix="/api/v1/notifications", tags=["Notifications"])
_READ_ALERT_IDS: Dict[str, Set[str]] = {}
_IST = ZoneInfo("Asia/Kolkata")


def get_pass_repository(config: AWSConfig = Depends(get_config)) -> IPassRepository:
    if config.local_mode or not config.dynamodb_passes_table:
        return LocalPassRepository(config.local_passes_file)
    return DynamoPassRepository(config.dynamodb_passes_table, config.aws_region)


def get_pass_service(
    config: AWSConfig = Depends(get_config),
    repo: IPassRepository = Depends(get_pass_repository),
) -> IPassService:
    return PassServiceImpl(repository=repo, scheduler_helper=SchedulerHelper(config))


def extract_user_context(request: Request, config: AWSConfig) -> Tuple[str, dict]:
    aws_event = request.scope.get("aws.event") or {}
    claims = (
        aws_event.get("requestContext", {})
        .get("authorizer", {})
        .get("jwt", {})
        .get("claims", {})
    )
    if claims.get("sub"):
        return str(claims["sub"]), claims

    if config.local_mode:
        return request.headers.get("X-User-Id", "local-user"), {}

    raise PassVaultException(
        PassVaultErrorCode.UNAUTHORIZED,
        "Missing or invalid authentication token.",
    )


@router.get("", response_model=ProfileSummaryDTO, response_model_exclude_none=True)
def get_my_profile(
    request: Request,
    config: AWSConfig = Depends(get_config),
    pass_service: IPassService = Depends(get_pass_service),
) -> ProfileSummaryDTO:
    user_id, claims = extract_user_context(request, config)
    return pass_service.get_profile(user_id, claims)


@router.get("/passes", response_model=List[PassRes], response_model_exclude_none=True)
def list_my_passes(
    request: Request,
    config: AWSConfig = Depends(get_config),
    pass_service: IPassService = Depends(get_pass_service),
) -> List[PassDTO]:
    user_id, _ = extract_user_context(request, config)
    return pass_service.list_passes(user_id)


@router.post("/passes", response_model=PassRes, status_code=201, response_model_exclude_none=True)
def create_my_pass(
    body: CreatePassReq,
    request: Request,
    config: AWSConfig = Depends(get_config),
    pass_service: IPassService = Depends(get_pass_service),
) -> PassDTO:
    user_id, _ = extract_user_context(request, config)
    return pass_service.create_pass(user_id, body)


@router.put("/passes/{pass_id}", response_model=PassRes, response_model_exclude_none=True)
def upsert_my_pass(
    pass_id: str,
    body: CreatePassReq,
    request: Request,
    config: AWSConfig = Depends(get_config),
    pass_service: IPassService = Depends(get_pass_service),
) -> PassDTO:
    user_id, _ = extract_user_context(request, config)
    return pass_service.upsert_pass(user_id, pass_id, body)


@router.delete("/passes/{pass_id}", response_model=DeletePassRes)
def delete_my_pass(
    pass_id: str,
    request: Request,
    config: AWSConfig = Depends(get_config),
    pass_service: IPassService = Depends(get_pass_service),
) -> DeletePassRes:
    user_id, _ = extract_user_context(request, config)
    pass_service.delete_pass(user_id, pass_id)
    return DeletePassRes(deleted=True, passId=pass_id)


class MarkAlertsReadReq(BaseModel):
    alertIds: List[str]


def _reminder_window_days(remind_option: str) -> int:
    normalized = (remind_option or "").strip().lower()
    if normalized.startswith("3"):
        return 3
    if normalized.startswith("1"):
        return 1
    if "morning" in normalized or normalized == "0":
        return 0
    return 3


@notifications_router.get("")
def list_my_notifications(
    request: Request,
    config: AWSConfig = Depends(get_config),
    pass_service: IPassService = Depends(get_pass_service),
) -> dict:
    user_id, _ = extract_user_context(request, config)
    passes = pass_service.list_passes(user_id)
    today = datetime.now(_IST).date()
    read_ids = _READ_ALERT_IDS.get(user_id, set())

    earlier_updates = []
    for item in passes:
        try:
            expiry_date = date.fromisoformat(item.validUntil)
        except ValueError:
            continue

        days_left = (expiry_date - today).days
        window_days = _reminder_window_days(item.remindOption)
        if days_left > window_days:
            continue

        alert_id = f"pass-expiry-{item.passId}-{item.validUntil}"
        if days_left < 0:
            time_label = f"Expired {abs(days_left)}d ago"
            title = "Railway Pass Expired"
            desc = (
                f"Your {item.fromStation} to {item.toStation} pass expired on "
                f"{item.validUntil}. Renew it before your next journey."
            )
            tone = "error"
        elif days_left == 0:
            time_label = "Expires today"
            title = "Railway Pass Expires Today"
            desc = (
                f"Your {item.fromStation} to {item.toStation} pass expires today "
                f"({item.validUntil}). Renew now to avoid penalty."
            )
            tone = "error"
        elif days_left == 1:
            time_label = "Expires tomorrow"
            title = "Railway Pass Expiring Tomorrow"
            desc = (
                f"Your {item.fromStation} to {item.toStation} pass expires tomorrow "
                f"({item.validUntil})."
            )
            tone = "warning"
        else:
            time_label = f"In {days_left} days"
            title = "Railway Pass Expiring Soon"
            desc = (
                f"Your {item.fromStation} to {item.toStation} pass expires in "
                f"{days_left} days ({item.validUntil})."
            )
            tone = "warning"

        earlier_updates.append(
            {
                "alertId": alert_id,
                "timeLabel": time_label,
                "title": title,
                "description": desc,
                "tone": tone,
                "read": alert_id in read_ids,
            }
        )

    unread_count = sum(1 for a in earlier_updates if not a["read"])
    return {
        "updatedAgoLabel": "Live",
        "unreadCount": unread_count,
        "featuredCriticalAlert": None,
        "earlierUpdates": earlier_updates,
    }


@notifications_router.patch("/read")
def mark_notifications_read(
    body: MarkAlertsReadReq,
    request: Request,
    config: AWSConfig = Depends(get_config),
) -> dict:
    user_id, _ = extract_user_context(request, config)
    bucket = _READ_ALERT_IDS.setdefault(user_id, set())
    for alert_id in body.alertIds:
        if alert_id.strip():
            bucket.add(alert_id.strip())
    return {"updated": True}
