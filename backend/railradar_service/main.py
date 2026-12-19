"""FastAPI application and AWS Lambda (Mangum) entrypoint for LLD 4."""

from __future__ import annotations

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from railradar_service.config.rail_config import get_rail_config
from railradar_service.controller.rail_controller import router as rail_router
from railradar_service.exception.global_exception_handler import (
    register_exception_handlers,
)


def create_app() -> FastAPI:
    cfg = get_rail_config()
    application = FastAPI(
        title="RailSaathi - RailRadar & Availability Service (LLD 4)",
        version="1.0.0",
    )

    application.add_middleware(
        CORSMiddleware,
        allow_origins=list(cfg.cors_origins) or ["*"],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    register_exception_handlers(application)
    application.include_router(rail_router)
    return application


app = create_app()

try:
    from mangum import Mangum

    lambda_handler = Mangum(app, lifespan="off")
except ImportError:  # Local runs without mangum installed still work via uvicorn
    lambda_handler = None


if __name__ == "__main__":
    import uvicorn

    uvicorn.run("railradar_service.main:app", host="0.0.0.0", port=8004, reload=True)
