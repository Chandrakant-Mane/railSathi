from typing import List, Tuple
from fastapi import APIRouter, Depends, Request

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
