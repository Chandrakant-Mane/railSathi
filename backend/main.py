import logging
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from mangum import Mangum

from auth_service.controller import router as auth_router
from cab_service.controller import router as cab_router
from daily_commute_service.controller import router as commute_router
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
from translate_service.controller import router as translate_router
from pass_vault_service.exception.global_exception_handler import (
    register_exception_handlers as register_pass_exceptions,
)
from railradar_service.controller.rail_controller import router as rail_router
from railradar_service.exception.global_exception_handler import (
    register_exception_handlers as register_rail_exceptions,
)
from train_search_service.controller.search_controller import router as search_router
from train_search_service.exception.global_exception_handler import (
    register_search_exception_handlers,
)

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
    register_rail_exceptions(app)
    register_search_exception_handlers(app)

    @app.exception_handler(Exception)
    async def unhandled_exception_handler(request, exc: Exception):  # type: ignore[no-untyped-def]
        from fastapi.responses import JSONResponse
        logging.getLogger("railsathi").exception("Unhandled server error: %s", exc)
        return JSONResponse(
            status_code=500,
            content={"errorCode": "INTERNAL_ERROR", "message": "An unexpected server error occurred."},
        )
    app.include_router(auth_router)
    app.include_router(ocr_router)
    app.include_router(pass_router)
    app.include_router(notifications_router)
    app.include_router(trip_router)
    app.include_router(tracking_router)
    app.include_router(cab_router)
    app.include_router(commute_router)
    app.include_router(translate_router)
    app.include_router(rail_router)
    app.include_router(search_router)

    @app.get("/health", tags=["Health"])
    def health_check() -> dict:
        return {
            "status": "ok",
            "services": [
                "auth_service",
                "ocr_service",
                "pass_vault_service",
                "journey_gps_service",
                "railradar_service",
                "train_search_service",
                "journey_gps_service",
                "cab_service",
                "daily_commute_service",
                "translate_service",
            ],
            "localMode": config.local_mode,
        }

    return app


app = create_integrated_app()
handler = Mangum(app, lifespan="off")
