"""Global exception types and FastAPI exception handlers following SHARED_CONTRACTS.md."""

from __future__ import annotations

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse


class RailServiceError(Exception):
    """Domain/service error mapped to a deterministic HTTP status and SHARED_CONTRACTS error code."""

    def __init__(self, code: str, message: str, status_code: int = 400) -> None:
        super().__init__(message)
        self.code = code
        self.message = message
        self.status_code = status_code


class UpstreamRailRadarError(Exception):
    """Raised when external RailRadar API fails (429, 5xx, timeout, network)."""

    def __init__(self, message: str, status_code: int = 502) -> None:
        super().__init__(message)
        self.message = message
        self.status_code = status_code


def _error_payload(code: str, message: str) -> dict:
    return {
        "success": False,
        "error": {
            "code": code,
            "message": message,
        },
    }


def register_exception_handlers(app: FastAPI) -> None:
    @app.exception_handler(RailServiceError)
    async def handle_rail_service_error(
        _request: Request, exc: RailServiceError
    ) -> JSONResponse:
        return JSONResponse(
            status_code=exc.status_code,
            content=_error_payload(exc.code, exc.message),
        )

    @app.exception_handler(UpstreamRailRadarError)
    async def handle_upstream_error(
        _request: Request, exc: UpstreamRailRadarError
    ) -> JSONResponse:
        code = "RATE_LIMITED" if exc.status_code == 429 else "UPSTREAM_UNAVAILABLE"
        return JSONResponse(
            status_code=exc.status_code,
            content=_error_payload(code, exc.message),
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
            content=_error_payload("INVALID_REQUEST", details or "Invalid request payload"),
        )

    @app.exception_handler(Exception)
    async def handle_unexpected_error(
        _request: Request, exc: Exception
    ) -> JSONResponse:
        return JSONResponse(
            status_code=500,
            content=_error_payload("INTERNAL_ERROR", str(exc) or "Internal server error"),
        )
