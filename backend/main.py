import logging
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from auth_service.controller import router as auth_router
from journey_gps_service.controller.trip_controller import (
    router as trip_router,
    tracking_router,
)
from journey_gps_service.exception.global_exception_handler import (
    register_exception_handlers as register_trip_exceptions,
)
from ocr_service.config.app_config import get_config as get_ocr_config
from ocr_service.controller.ocr_controller import router as ocr_router
from ocr_service.exception.global_exception_handler import (
    register_exception_handlers as register_ocr_exceptions,
)
from pass_vault_service.controller.pass_controller import (
    notifications_router,
    router as pass_router,
)
from pass_vault_service.exception.global_exception_handler import (
    register_exception_handlers as register_pass_exceptions,
)
from tdr_alert_service.app import router as tdr_router

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(levelname)s [%(name)s] %(message)s",
)


def create_integrated_app() -> FastAPI:
    config = get_ocr_config()
    app = FastAPI(
        title="RailSathi Integrated Backend (Local Dev)",
        version="1.0.0",
        description="Unified local gateway mounting OCR Extraction (LLD 1) and Pass Vault (LLD 2).",
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=list(config.cors_origins),
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    register_ocr_exceptions(app)
    register_pass_exceptions(app)
    register_trip_exceptions(app)
    app.include_router(auth_router)
    app.include_router(ocr_router)
    app.include_router(pass_router)
    app.include_router(notifications_router)
    app.include_router(trip_router)
    app.include_router(tracking_router)
    app.include_router(tdr_router)

    @app.get("/health", tags=["Health"])
    def health_check() -> dict:
        return {
            "status": "ok",
            "services": [
                "auth_service",
                "ocr_service",
                "pass_vault_service",
                "journey_gps_service",
                "tdr_alert_service",
            ],
            "localMode": config.local_mode,
        }

    return app


app = create_integrated_app()
