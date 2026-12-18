import json
from datetime import datetime, timezone, timedelta
from typing import Any, Dict

IST = timezone(timedelta(hours=5, minutes=30))


def now_ist_iso() -> str:
    """Return current timestamp formatted in IST (+05:30) per SHARED_CONTRACTS.md."""
    return datetime.now(IST).isoformat(timespec="seconds")


class JourneyServiceError(Exception):
    """Domain exception carrying a SHARED_CONTRACTS ErrorCode and HTTP status."""

    def __init__(self, code: str, message: str, status_code: int = 400) -> None:
        super().__init__(message)
        self.code = code
        self.message = message
        self.status_code = status_code


def build_success_response(data: Any, status_code: int = 200) -> Dict[str, Any]:
    """Build API Gateway proxy response with SHARED_CONTRACTS success envelope."""
    return {
        "statusCode": status_code,
        "headers": {
            "Content-Type": "application/json",
            "Access-Control-Allow-Origin": "*",
        },
        "body": json.dumps(
            {
                "success": True,
                "data": data,
                "timestampIst": now_ist_iso(),
            }
        ),
    }


def build_error_response(code: str, message: str, status_code: int) -> Dict[str, Any]:
    """Build API Gateway proxy response with SHARED_CONTRACTS error envelope."""
    return {
        "statusCode": status_code,
        "headers": {
            "Content-Type": "application/json",
            "Access-Control-Allow-Origin": "*",
        },
        "body": json.dumps(
            {
                "success": False,
                "error": {
                    "code": code,
                    "message": message,
                },
            }
        ),
    }


def handle_exception(exc: Exception) -> Dict[str, Any]:
    """Global exception handler converting exceptions into standard API error envelopes."""
    if isinstance(exc, JourneyServiceError):
        return build_error_response(exc.code, exc.message, exc.status_code)
    if isinstance(exc, ValueError):
        return build_error_response("INVALID_FILE", str(exc), 400)
    return build_error_response("INTERNAL_ERROR", "An unexpected internal error occurred.", 500)
