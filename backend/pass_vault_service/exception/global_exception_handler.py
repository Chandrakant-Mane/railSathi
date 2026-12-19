import logging
from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from pass_vault_service.exception.custom_exception import (
    PassVaultErrorCode,
    PassVaultException,
)

logger = logging.getLogger("pass_vault_service")


def _build_error_payload(
    code: str,
    message: str,
    existing_pass_id: str | None = None,
) -> dict:
    payload: dict = {
        "success": False,
        "errorCode": code,
        "message": message,
        "error": {"code": code, "message": message},
    }
    if existing_pass_id:
        payload["existingPassId"] = existing_pass_id
    return payload


def register_exception_handlers(app: FastAPI) -> None:
    @app.exception_handler(PassVaultException)
    async def handle_pass_vault_exception(
        _request: Request, exc: PassVaultException
    ) -> JSONResponse:
        logger.warning(
            "PassVaultException [%s] (%s): %s",
            exc.error_code.value,
            exc.status_code,
            exc.message,
        )
        return JSONResponse(
            status_code=exc.status_code,
            content=_build_error_payload(
                exc.error_code.value, exc.message, exc.existing_pass_id
            ),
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
                PassVaultErrorCode.INVALID_PASS_DATA.value,
                f"Invalid pass payload: {details}",
            ),
        )

    @app.exception_handler(Exception)
    async def handle_unexpected_exception(
        _request: Request, exc: Exception
    ) -> JSONResponse:
        logger.exception("Unhandled exception in Pass Vault service: %s", exc)
        return JSONResponse(
            status_code=500,
            content=_build_error_payload(
                PassVaultErrorCode.INTERNAL_ERROR.value,
                "An unexpected error occurred in Pass Vault service.",
            ),
        )
