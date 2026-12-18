
from dotenv import load_dotenv
load_dotenv()

from journey_gps_service.app import app
from ocr_service.controller.ocr_controller import router as ocr_router
from ocr_service.exception.global_exception_handler import register_exception_handlers

register_exception_handlers(app)
app.include_router(ocr_router)
