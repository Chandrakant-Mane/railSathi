import logging
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from mangum import Mangum

from pass_vault_service.config.aws_config import get_config
from pass_vault_service.controller.pass_controller import (
    notifications_router,
    router as pass_router,
)
from pass_vault_service.exception.global_exception_handler import (
    register_exception_handlers,
)

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(levelname)s [%(name)s] %(message)s",
)


def create_app() -> FastAPI:
    config = get_config()
    app = FastAPI(
        title="RailSathi Pass Vault & Reminder Service",
        version="1.0.0",
        description="Pass Vault CRUD, duplicate detection, and IST EventBridge/SNS reminders.",
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=list(config.cors_origins),
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    register_exception_handlers(app)
    app.include_router(pass_router)
    app.include_router(notifications_router)

    @app.get("/health", tags=["Health"])
    def health_check() -> dict:
        cfg = get_config()
        return {
            "status": "ok",
            "service": "pass_vault_service",
            "localMode": cfg.local_mode,
        }

    return app


app = create_app()
handler = Mangum(app, lifespan="off")
