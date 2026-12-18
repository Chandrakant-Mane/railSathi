from fastapi import APIRouter, Depends, Request, Response

from ocr_service.config.app_config import AppConfig, get_config
from ocr_service.constant.error_code_enum import ErrorCodeEnum
from ocr_service.exception.custom_exception import AppException
from ocr_service.pojo.req.extract_req import ExtractReq
from ocr_service.pojo.req.presign_req import PresignReq
from ocr_service.pojo.res.extract_res import ExtractRes
from ocr_service.pojo.res.presign_res import PresignRes
from ocr_service.service.impl.bedrock_vision_client import BedrockVisionClient
from ocr_service.service.impl.gemini_vision_client import GeminiVisionClient
from ocr_service.service.impl.ocr_service_impl import OCRServiceImpl
from ocr_service.service.interfaces.i_ocr_service import IOCRService
from ocr_service.util.s3_presign_util import StorageUtil

router = APIRouter(prefix="/api/v1/documents", tags=["OCR Extraction Service"])


def get_storage_util(config: AppConfig = Depends(get_config)) -> StorageUtil:
    return StorageUtil(config)


def get_ocr_service(
    config: AppConfig = Depends(get_config),
    storage_util: StorageUtil = Depends(get_storage_util),
) -> IOCRService:
    bedrock_client = BedrockVisionClient(config)
    gemini_client = GeminiVisionClient(config)
    return OCRServiceImpl(
        config=config,
        storage_util=storage_util,
        bedrock_client=bedrock_client,
        gemini_client=gemini_client,
    )


def extract_user_id(request: Request, config: AppConfig) -> str:
    """Extract Cognito sub from API Gateway JWT claims, or fallback in local mode."""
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

    raise AppException(ErrorCodeEnum.UNAUTHORIZED, "Missing or invalid authentication token.")


@router.post("/presigned-urls", response_model=PresignRes)
def create_presigned_upload(
    body: PresignReq,
    request: Request,
    config: AppConfig = Depends(get_config),
    ocr_service: IOCRService = Depends(get_ocr_service),
) -> PresignRes:
    user_id = extract_user_id(request, config)
    result = ocr_service.generate_presigned_url(
        user_id=user_id,
        file_name=body.fileName,
        mime_type=body.mimeType,
        size_bytes=body.sizeBytes,
    )
    return PresignRes(**result)


@router.put("/local-upload/{s3_key:path}", status_code=200)
async def upload_local_document(
    s3_key: str,
    request: Request,
    config: AppConfig = Depends(get_config),
    storage_util: StorageUtil = Depends(get_storage_util),
) -> Response:
    if not config.local_mode:
        raise AppException(
            ErrorCodeEnum.NOT_FOUND,
            "Local upload endpoint is disabled in non-local environments.",
        )
    data = await request.body()
    mime_type = request.headers.get("content-type", "image/jpeg").split(";")[0].strip()
    storage_util.save_local_object(s3_key=s3_key, data=data, mime_type=mime_type)
    return Response(status_code=200)


@router.post("/tickets/scan", response_model=ExtractRes)
def scan_ticket(
    body: ExtractReq,
    request: Request,
    config: AppConfig = Depends(get_config),
    ocr_service: IOCRService = Depends(get_ocr_service),
) -> ExtractRes:
    user_id = extract_user_id(request, config)
    dto = ocr_service.extract_from_s3(
        user_id=user_id,
        s3_key=body.s3Key,
        document_id=body.documentId,
        document_kind="TICKET",
    )
    return ExtractRes(**dto.model_dump())


@router.post("/passes/scan", response_model=ExtractRes)
def scan_pass(
    body: ExtractReq,
    request: Request,
    config: AppConfig = Depends(get_config),
    ocr_service: IOCRService = Depends(get_ocr_service),
) -> ExtractRes:
    user_id = extract_user_id(request, config)
    dto = ocr_service.extract_from_s3(
        user_id=user_id,
        s3_key=body.s3Key,
        document_id=body.documentId,
        document_kind="PASS",
    )
    return ExtractRes(**dto.model_dump())
