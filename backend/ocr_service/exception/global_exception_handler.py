import logging
from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from ocr_service.constant.error_code_enum import ErrorCodeEnum
from ocr_service.exception.custom_exception import AppException

logger = logging.getLogger("ocr_service")


def _build_error_payload(code: str, message: str) -> dict:
    """Return error payload compatible with both frontend ApiHttpClient and SHARED_CONTRACTS."""
    return {
        "success": False,
        "errorCode": code,
        "message": message,
        "error": {
            "code": code,
            "message": message,
        },
    }


def register_exception_handlers(app: FastAPI) -> None:
    """Attach centralized exception handlers to the FastAPI application."""

    @app.exception_handler(AppException)
    async def handle_app_exception(_request: Request, exc: AppException) -> JSONResponse:
        logger.warning(
            "AppException [%s] (%s): %s",
            exc.error_code.value,
            exc.status_code,
            exc.message,
        )
        return JSONResponse(
            status_code=exc.status_code,
            content=_build_error_payload(exc.error_code.value, exc.message),
        )

    @app.exception_handler(RequestValidationError)
    async def handle_validation_error(
        _request: Request, exc: RequestValidationError
    ) -> JSONResponse:
        details = "; ".join(
            f"{'.'.join(str(loc) for loc in err['loc'])}: {err['msg']}"
            for err in exc.errors()
        )
        return JSONResponse(
            status_code=400,
            content=_build_error_payload(
                ErrorCodeEnum.INVALID_FILE.value,
                f"Invalid request payload: {details}",
            ),
        )

    @app.exception_handler(Exception)
    async def handle_unexpected_exception(
        _request: Request, exc: Exception
    ) -> JSONResponse:
        logger.exception("Unhandled exception in OCR service: %s", exc)
        return JSONResponse(
            status_code=500,
            content=_build_error_payload(
                ErrorCodeEnum.INTERNAL_ERROR.value,
                "An unexpected error occurred while processing the request.",
            ),
        )
