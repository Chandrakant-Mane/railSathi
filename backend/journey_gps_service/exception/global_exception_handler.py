import logging
from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from journey_gps_service.exception.custom_exception import (
    TripErrorCode,
    TripException,
)

logger = logging.getLogger("journey_gps_service")


def _build_error_payload(code: str, message: str) -> dict:
    return {
        "success": False,
        "errorCode": code,
        "message": message,
        "error": {"code": code, "message": message},
    }


def register_exception_handlers(app: FastAPI) -> None:
    @app.exception_handler(TripException)
    async def handle_trip_exception(_request: Request, exc: TripException) -> JSONResponse:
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
                TripErrorCode.INVALID_TRIP_DATA.value,
                f"Invalid trip payload: {details}",
            ),
        )
