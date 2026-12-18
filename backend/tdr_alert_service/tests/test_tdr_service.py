import json
from typing import Optional
from unittest.mock import MagicMock

import pytest

from tdr_alert_service.app import InMemoryAlertRepository
from tdr_alert_service.config.app_config import AppConfig
from tdr_alert_service.controller.alert_controller import lambda_handler
from tdr_alert_service.service.impl.tdr_service_impl import TdrServiceImpl


@pytest.fixture
def config() -> AppConfig:
    return AppConfig(
        aws_region="ap-south-1",
        dynamodb_alerts_table="AlertsTable",
        tdr_window_hours=3,
        timezone_name="Asia/Kolkata",
        sns_alerts_topic_arn="arn:aws:sns:ap-south-1:123456789012:TdrAlertsTopic",
        irctc_tdr_portal_url="https://www.irctc.co.in/nget/train-search",
    )


@pytest.fixture
def repo() -> InMemoryAlertRepository:
    return InMemoryAlertRepository()


@pytest.fixture
def sns_mock() -> MagicMock:
    return MagicMock()


@pytest.fixture
def service(repo: InMemoryAlertRepository, config: AppConfig, sns_mock: MagicMock) -> TdrServiceImpl:
    return TdrServiceImpl(repository=repo, config=config, sns_client=sns_mock)


def _api_event(method: str, path: str, body: Optional[dict] = None, user_id: str = "user-123") -> dict:
    return {
        "rawPath": path,
        "requestContext": {
            "http": {"method": method},
            "authorizer": {"jwt": {"claims": {"sub": user_id}}},
        },
        "body": json.dumps(body) if body is not None else None,
    }


def test_it03_safe_connection_returns_missed_false(
    service: TdrServiceImpl, repo: InMemoryAlertRepository, sns_mock: MagicMock
) -> None:
    """IT-03: leg1ArrivalIst='14:40' and leg2DepIst='15:00' must return missed=false."""
    event = _api_event(
        "POST",
        "/v1/tdr/evaluate",
        {
            "pnr": "4829104821",
            "trainNo": "12952",
            "leg1ArrivalIst": "14:40",
            "leg2DepIst": "15:00",
        },
    )
    resp = lambda_handler(event, service=service)
    assert resp["statusCode"] == 200
    payload = json.loads(resp["body"])
    assert payload["success"] is True
    assert payload["data"]["missed"] is False
    assert payload["data"]["deadlineIst"] is None
    assert repo.list_alerts("user-123") == []
    sns_mock.publish.assert_not_called()


def test_workflow2_missed_connection_saves_alert_and_publishes_sns(
    service: TdrServiceImpl, repo: InMemoryAlertRepository, sns_mock: MagicMock
) -> None:
    """Workflow 2: leg1ArrivalIst='15:15' > leg2DepIst='15:00' -> deadlineIst='18:15', saves alert & SNS."""
    event = _api_event(
        "POST",
        "/v1/tdr/evaluate",
        {
            "tripId": "trip_12952",
            "pnr": "4829104821",
            "trainNo": "12952",
            "leg1ArrivalIst": "15:15",
            "leg2DepIst": "15:00",
            "delayMinutes": 50,
            "transferStation": "Pune",
        },
    )
    resp = lambda_handler(event, service=service)
    assert resp["statusCode"] == 200
    data = json.loads(resp["body"])["data"]
    assert data["missed"] is True
    assert data["deadlineIst"] == "18:15"
    assert data["reason"] == "Train Late Running / Missed Connection"
    assert "4829104821" in data["copyProof"]
    assert "18:15" in data["copyProof"]
    assert data["alertId"].startswith("alert_")

    alerts = repo.list_alerts("user-123")
    assert len(alerts) == 1
    assert alerts[0].deadlineIst == "18:15"
    assert alerts[0].read is False

    sns_mock.publish.assert_called_once()
    sns_msg = json.loads(sns_mock.publish.call_args.kwargs["Message"])
    assert sns_msg["eventType"] == "TDR_MISSED"
    assert sns_msg["userId"] == "user-123"
    assert sns_msg["pnr"] == "4829104821"
    assert sns_msg["deadlineIst"] == "18:15"
    assert sns_msg["delayProof"] == data["copyProof"]


def test_equal_arrival_and_departure_is_not_missed(service: TdrServiceImpl) -> None:
    """Boundary: leg1ArrivalIst == leg2DepIst does not trigger missed=true."""
    event = _api_event(
        "POST",
        "/v1/tdr/evaluate",
        {
            "pnr": "4829104821",
            "trainNo": "12952",
            "leg1ArrivalIst": "15:00",
            "leg2DepIst": "15:00",
        },
    )
    resp = lambda_handler(event, service=service)
    assert resp["statusCode"] == 200
    assert json.loads(resp["body"])["data"]["missed"] is False


def test_notifications_timeline_mark_read_and_trip_tdr_packet(
    service: TdrServiceImpl,
) -> None:
    """UI Mapping: /api/v1/trips/{tripId}/tdr, /api/v1/notifications, and /api/v1/notifications/read."""
    eval_event = _api_event(
        "POST",
        "/api/v1/trips/trip_demo_01/tdr",
        {
            "pnr": "4829104821",
            "trainNo": "12952",
            "leg1ArrivalIst": "2026-12-18T15:15:00+05:30",
            "leg2DepIst": "2026-12-18T15:00:00+05:30",
            "platform": "PF 4",
        },
    )
    eval_resp = lambda_handler(eval_event, service=service)
    assert eval_resp["statusCode"] == 200
    alert_id = json.loads(eval_resp["body"])["data"]["alertId"]

    packet_resp = lambda_handler(
        _api_event("GET", "/api/v1/trips/trip_demo_01/tdr"), service=service
    )
    assert packet_resp["statusCode"] == 200
    packet = json.loads(packet_resp["body"])["data"]
    assert packet["tripId"] == "trip_demo_01"
    assert packet["deadlineTimeLabel"] == "18:15 IST"
    assert packet["remainingMinutes"] == 180

    notif_resp = lambda_handler(_api_event("GET", "/api/v1/notifications"), service=service)
    assert notif_resp["statusCode"] == 200
    timeline = json.loads(notif_resp["body"])["data"]
    assert timeline["unreadCount"] == 1
    assert timeline["featuredCriticalAlert"]["alertId"] == alert_id

    read_resp = lambda_handler(
        _api_event("PATCH", "/api/v1/notifications/read", {"alertIds": [alert_id]}),
        service=service,
    )
    assert read_resp["statusCode"] == 200
    assert json.loads(read_resp["body"])["data"]["unreadCount"] == 0

    alerts_resp = lambda_handler(_api_event("GET", "/v1/alerts"), service=service)
    assert alerts_resp["statusCode"] == 200
    assert json.loads(alerts_resp["body"])["data"][0]["read"] is True
