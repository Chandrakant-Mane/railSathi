"""Standalone FastAPI + AWS Lambda entrypoint for Train Search Microservice."""

from __future__ import annotations

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from train_search_service.config.search_config import get_search_config
from train_search_service.controller.search_controller import router as search_router
from train_search_service.exception.global_exception_handler import (
    register_search_exception_handlers,
)


def create_app() -> FastAPI:
    cfg = get_search_config()
    application = FastAPI(
        title="RailSaathi - Train Search Microservice",
        version="1.0.0",
    )
    application.add_middleware(
        CORSMiddleware,
        allow_origins=list(cfg.cors_origins) or ["*"],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )
    register_search_exception_handlers(application)
    application.include_router(search_router)
    return application


app = create_app()

try:
    from mangum import Mangum

    lambda_handler = Mangum(app, lifespan="off")
except ImportError:
    lambda_handler = None
