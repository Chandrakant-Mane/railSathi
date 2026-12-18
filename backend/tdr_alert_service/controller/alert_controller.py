import json
import re
from typing import Any, Dict, Optional

from pydantic import ValidationError

from tdr_alert_service.config.app_config import AppConfig
from tdr_alert_service.dto.tdr_proof_dto import (
    MarkAlertsReadRequestDTO,
    TdrEvaluateRequestDTO,
)
from tdr_alert_service.exception.global_exception_handler import (
    TdrServiceError,
    build_error_response,
    build_success_response,
    handle_exception,
)
from tdr_alert_service.repository.impl.dynamo_alert_repository import DynamoAlertRepository
from tdr_alert_service.service.impl.tdr_service_impl import TdrServiceImpl
from tdr_alert_service.service.interfaces.i_tdr_service import ITdrService

_TRIP_TDR_RE = re.compile(r"^/(?:api/)?v1/trips/([^/]+)/tdr$")

_DEFAULT_SERVICE: Optional[ITdrService] = None


def _get_default_service() -> ITdrService:
    global _DEFAULT_SERVICE
    if _DEFAULT_SERVICE is None:
        config = AppConfig.from_env()
        repo = DynamoAlertRepository(config)
        _DEFAULT_SERVICE = TdrServiceImpl(repo, config)
    return _DEFAULT_SERVICE


def _extract_user_id(event: Dict[str, Any], body: Dict[str, Any]) -> str:
    """Extract userId from Cognito JWT claims, x-user-id header, body, or query."""
    req_ctx = event.get("requestContext") or {}
    authorizer = req_ctx.get("authorizer") or {}
    jwt_claims = (authorizer.get("jwt") or {}).get("claims") or authorizer.get("claims") or {}
    if jwt_claims.get("sub"):
        return str(jwt_claims["sub"])

    headers = {k.lower(): v for k, v in (event.get("headers") or {}).items()}
    if headers.get("x-user-id"):
        return str(headers["x-user-id"])
    if body.get("userId"):
        return str(body["userId"])

    query = event.get("queryStringParameters") or {}
    if query.get("userId"):
        return str(query["userId"])

    return "demo-user"


def _parse_body(event: Dict[str, Any]) -> Dict[str, Any]:
    raw_body = event.get("body")
    if not raw_body:
        return {}
    if isinstance(raw_body, dict):
        return raw_body
    try:
        return json.loads(raw_body)
    except json.JSONDecodeError as exc:
        raise TdrServiceError("INVALID_FILE", f"Invalid JSON body: {exc}", 400) from exc


def lambda_handler(
    event: Dict[str, Any],
    context: Any = None,
    service: Optional[ITdrService] = None,
) -> Dict[str, Any]:
    """AWS Lambda entry point for TDR & Alert Service (LLD 5)."""
    try:
        svc = service or _get_default_service()
        req_ctx = event.get("requestContext") or {}
        http_info = req_ctx.get("http") or {}
        method = (http_info.get("method") or event.get("httpMethod") or "GET").upper()
        path = (event.get("rawPath") or event.get("path") or "/").rstrip("/") or "/"

        body = _parse_body(event)
        user_id = _extract_user_id(event, body)

        if path in ("/v1/tdr/evaluate", "/api/v1/tdr/evaluate") and method == "POST":
            dto = TdrEvaluateRequestDTO(**body)
            res = svc.evaluate_tdr(user_id, dto)
            return build_success_response(res.model_dump(), status_code=200)

        trip_tdr_match = _TRIP_TDR_RE.match(path)
        if trip_tdr_match:
            trip_id = trip_tdr_match.group(1)
            if method == "POST":
                dto = TdrEvaluateRequestDTO(**{**body, "tripId": trip_id})
                res = svc.evaluate_tdr(user_id, dto)
                return build_success_response(res.model_dump(), status_code=200)
            if method == "GET":
                packet = svc.get_tdr_packet(user_id, trip_id)
                return build_success_response(packet, status_code=200)

        if path in ("/v1/alerts", "/api/v1/alerts") and method == "GET":
            alerts = svc.list_alerts(user_id)
            return build_success_response(alerts, status_code=200)

        if path in ("/api/v1/notifications", "/v1/notifications") and method == "GET":
            timeline = svc.get_notifications_timeline(user_id)
            return build_success_response(timeline, status_code=200)

        if path in ("/api/v1/notifications/read", "/v1/notifications/read") and method in (
            "POST",
            "PATCH",
        ):
            dto = MarkAlertsReadRequestDTO(**body)
            data = svc.mark_alerts_read(user_id, dto)
            return build_success_response(data, status_code=200)

        return build_error_response("INTERNAL_ERROR", f"Route not found: {method} {path}", 404)
    except ValidationError as exc:
        return build_error_response("INVALID_FILE", str(exc), 400)
    except Exception as exc:
        return handle_exception(exc)
