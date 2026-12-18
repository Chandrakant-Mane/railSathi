import json
import re
from typing import Any, Dict, Optional

from pydantic import ValidationError

from journey_gps_service.config.app_config import AppConfig
from journey_gps_service.dto.gps_update_dto import (
    CreateTripRequestDTO,
    GpsUpdateRequestDTO,
)
from journey_gps_service.exception.global_exception_handler import (
    JourneyServiceError,
    build_error_response,
    build_success_response,
    handle_exception,
)
from journey_gps_service.repository.impl.dynamo_trip_repository import DynamoTripRepository
from journey_gps_service.service.impl.trip_service_impl import TripServiceImpl
from journey_gps_service.service.interfaces.i_trip_service import ITripService

_TRIP_DETAIL_RE = re.compile(r"^/(?:api/)?v1/trips/([^/]+)$")
_GPS_RE = re.compile(r"^/(?:api/)?v1/(?:trips/([^/]+)/gps|tracking/([^/]+)/telemetry)$")
_AWAKE_RE = re.compile(r"^/(?:api/)?v1/(?:trips/([^/]+)/awake|tracking/([^/]+)/acknowledgements)$")

_DEFAULT_SERVICE: Optional[ITripService] = None


def _get_default_service() -> ITripService:
    global _DEFAULT_SERVICE
    if _DEFAULT_SERVICE is None:
        config = AppConfig.from_env()
        repo = DynamoTripRepository(config)
        _DEFAULT_SERVICE = TripServiceImpl(repo, config)
    return _DEFAULT_SERVICE


def _extract_user_id(event: Dict[str, Any], body: Dict[str, Any]) -> str:
    """Extract userId from Cognito JWT claims, x-user-id header, or request body."""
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
        raise JourneyServiceError("INVALID_FILE", f"Invalid JSON body: {exc}", 400) from exc


def lambda_handler(
    event: Dict[str, Any],
    context: Any = None,
    service: Optional[ITripService] = None,
) -> Dict[str, Any]:
    """AWS Lambda entry point for Journey & GPS Tracking Service (LLD 3)."""
    try:
        svc = service or _get_default_service()
        req_ctx = event.get("requestContext") or {}
        http_info = req_ctx.get("http") or {}
        method = (http_info.get("method") or event.get("httpMethod") or "GET").upper()
        path = (event.get("rawPath") or event.get("path") or "/").rstrip("/") or "/"

        body = _parse_body(event)
        user_id = _extract_user_id(event, body)

        if path in ("/v1/trips", "/api/v1/trips"):
            if method == "POST":
                dto = CreateTripRequestDTO(**body)
                data = svc.create_trip(user_id, dto)
                return build_success_response(data, status_code=201)
            if method == "GET":
                data = svc.list_trips(user_id)
                return build_success_response(data, status_code=200)

        detail_match = _TRIP_DETAIL_RE.match(path)
        if detail_match and method == "GET":
            trip_id = detail_match.group(1)
            data = svc.get_trip(user_id, trip_id)
            return build_success_response(data, status_code=200)

        gps_match = _GPS_RE.match(path)
        if gps_match and method == "POST":
            trip_id = gps_match.group(1) or gps_match.group(2)
            dto = GpsUpdateRequestDTO(**body)
            res = svc.ingest_gps(user_id, trip_id, dto)
            return build_success_response(res.model_dump(), status_code=200)

        awake_match = _AWAKE_RE.match(path)
        if awake_match and method == "POST":
            trip_id = awake_match.group(1) or awake_match.group(2)
            data = svc.acknowledge_awake(user_id, trip_id)
            return build_success_response(data, status_code=200)

        return build_error_response("INTERNAL_ERROR", f"Route not found: {method} {path}", 404)
    except ValidationError as exc:
        return build_error_response("INVALID_FILE", str(exc), 400)
    except Exception as exc:
        return handle_exception(exc)
