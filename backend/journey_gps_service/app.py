import logging
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from mangum import Mangum

from journey_gps_service.config.app_config import get_config
from journey_gps_service.controller.trip_controller import router as trip_router
from journey_gps_service.exception.global_exception_handler import (
    register_exception_handlers,
)

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(levelname)s [%(name)s] %(message)s",
)


def create_app() -> FastAPI:
    config = get_config()
    app = FastAPI(
        title="RailSathi Journey & Trip Service (LLD 3 - Trip CRUD)",
        version="1.0.0",
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=list(config.cors_origins),
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    register_exception_handlers(app)
    app.include_router(trip_router)

    @app.get("/health", tags=["Health"])
    def health_check() -> dict:
        cfg = get_config()
        return {
            "status": "ok",
            "service": "journey_gps_service",
            "localMode": cfg.local_mode,
        }

    return app


app = create_app()
handler = Mangum(app, lifespan="off")
