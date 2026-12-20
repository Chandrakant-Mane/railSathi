"""Exception types and FastAPI handlers for Train Search Microservice."""

from __future__ import annotations

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse


class SearchServiceError(Exception):
    def __init__(self, code: str, message: str, status_code: int = 400) -> None:
        super().__init__(message)
        self.code = code
        self.message = message
        self.status_code = status_code


class UpstreamProviderError(Exception):
    def __init__(self, message: str, status_code: int = 502) -> None:
        super().__init__(message)
        self.message = message
        self.status_code = status_code


def register_search_exception_handlers(app: FastAPI) -> None:
    @app.exception_handler(SearchServiceError)
    async def handle_search_error(_req: Request, exc: SearchServiceError) -> JSONResponse:
        return JSONResponse(
            status_code=exc.status_code,
            content={"errorCode": exc.code, "message": exc.message},
        )

    @app.exception_handler(UpstreamProviderError)
    async def handle_upstream_error(
        _req: Request, exc: UpstreamProviderError
    ) -> JSONResponse:
        code = "RATE_LIMITED" if exc.status_code == 429 else "PROVIDER_UNAVAILABLE"
        return JSONResponse(
            status_code=exc.status_code,
            content={"errorCode": code, "message": exc.message},
        )
