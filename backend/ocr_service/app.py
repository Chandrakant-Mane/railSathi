import logging
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from mangum import Mangum

from ocr_service.config.app_config import get_config
from ocr_service.controller.ocr_controller import router as ocr_router
from ocr_service.exception.global_exception_handler import register_exception_handlers

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(levelname)s [%(name)s] %(message)s",
)


def create_app() -> FastAPI:
    config = get_config()
    app = FastAPI(
        title="RailSathi OCR Extraction Service",
        version="1.0.0",
        description="Stateless OCR microservice (Bedrock primary + Gemini fallback).",
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=list(config.cors_origins),
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    register_exception_handlers(app)
    app.include_router(ocr_router)

    @app.get("/health", tags=["Health"])
    def health_check() -> dict:
        cfg = get_config()
        return {
            "status": "ok",
            "service": "ocr_service",
            "localMode": cfg.local_mode,
            "bedrockEnabled": cfg.bedrock_enabled,
        }

    return app


app = create_app()
handler = Mangum(app, lifespan="off")
