from unittest.mock import MagicMock, patch
from fastapi.testclient import TestClient

from daily_commute_service.controller import evaluate_stops_before_source
from main import app

client = TestClient(app)

SAMPLE_ROUTE = [
    {"stationCode": "KOP", "stationName": "Kolhapur"},
    {"stationCode": "MRJ", "stationName": "Miraj Jn"},
    {"stationCode": "SLI", "stationName": "Sangli"},
    {"stationCode": "BVQ", "stationName": "Bhilavdi"},
    {"stationCode": "PUNE", "stationName": "Pune Jn"},
]


def _make_mock_http(responses):
    mock_http = MagicMock()
    if isinstance(responses, list):
        mock_http.__enter__.return_value.get.side_effect = responses
    else:
        mock_http.__enter__.return_value.get.return_value = responses
    return mock_http


def _make_resp(status_code=200, payload=None):
    resp = MagicMock()
    resp.status_code = status_code
    resp.json.return_value = payload if payload is not None else {}
    return resp


def _create_sample_train(headers, notify_stops=None):
    body = {
        "trainNumber": "11030",
        "trainName": "Koyna Express",
        "fromStation": "Bhilavdi (BVQ)",
        "toStation": "Pune Jn (PUNE)",
        "departureTime": "09:55",
    }
    if notify_stops is not None:
        body["notifyStopsBefore"] = notify_stops
    res = client.post("/api/v1/users/me/commute-trains", json=body, headers=headers)
    assert res.status_code == 201
    return res.json()


def test_commute_train_crud_and_railradar_two_stops_alert(tmp_path, monkeypatch):
    monkeypatch.setattr(
        "daily_commute_service.controller._LOCAL_COMMUTE_FILE",
        tmp_path / "commute.json",
    )
    monkeypatch.setenv("RAILRADAR_API_KEY", "rg_test_key")
    headers = {"X-User-Id": "commute-user"}

    created = _create_sample_train(headers, notify_stops=[2, 1])
    commute_id = created["commuteId"]

    list_res = client.get("/api/v1/users/me/commute-trains", headers=headers)
    assert list_res.status_code == 200
    assert [t["commuteId"] for t in list_res.json()] == [commute_id]

    mock_http = _make_mock_http(
        _make_resp(
            200,
            {
                "success": True,
                "data": {
                    "trainNumber": "11030",
                    "trainName": "Koyna Express",
                    "currentStation": {
                        "code": "MRJ",
                        "name": "Miraj Jn",
                        "delayMinutes": 4,
                    },
                    "route": SAMPLE_ROUTE,
                },
            },
        )
    )
    with patch("daily_commute_service.controller.httpx.Client", return_value=mock_http):
        live_res = client.get(
            f"/api/v1/users/me/commute-trains/{commute_id}/live",
            headers=headers,
        )

    assert live_res.status_code == 200
    body = live_res.json()
    assert body["stopsBeforeSource"] == 2
    assert body["alertTriggered"] is True
    assert "2 stations before" in body["alertHeadline"]
    assert "4 min late" in body["statusMessage"]

    del_res = client.delete(
        f"/api/v1/users/me/commute-trains/{commute_id}",
        headers=headers,
    )
    assert del_res.status_code == 200

    list_after = client.get("/api/v1/users/me/commute-trains", headers=headers)
    assert list_after.status_code == 200
    assert list_after.json() == []


def test_invalid_train_number_rejected(tmp_path, monkeypatch):
    monkeypatch.setattr(
        "daily_commute_service.controller._LOCAL_COMMUTE_FILE",
        tmp_path / "commute.json",
    )
    res = client.post(
        "/api/v1/users/me/commute-trains",
        json={
            "trainNumber": "ABC",
            "fromStation": "Bhilavdi (BVQ)",
            "toStation": "Pune Jn (PUNE)",
            "departureTime": "09:55",
        },
        headers={"X-User-Id": "commute-user"},
    )
    assert res.status_code == 400


def test_live_status_unconfigured_key_and_404(tmp_path, monkeypatch):
    monkeypatch.setattr(
        "daily_commute_service.controller._LOCAL_COMMUTE_FILE",
        tmp_path / "commute.json",
    )
    monkeypatch.delenv("RAILRADAR_API_KEY", raising=False)
    monkeypatch.setattr("daily_commute_service.controller._CACHED_RAILRADAR_KEY", None)
    headers = {"X-User-Id": "commute-user"}

    not_found = client.get(
        "/api/v1/users/me/commute-trains/cmt_missing/live",
        headers=headers,
    )
    assert not_found.status_code == 404

    created = _create_sample_train(headers)
    live_res = client.get(
        f"/api/v1/users/me/commute-trains/{created['commuteId']}/live",
        headers=headers,
    )
    assert live_res.status_code == 200
    assert live_res.json()["source"] == "unconfigured"
    assert live_res.json()["alertTriggered"] is False


def test_live_status_schedule_fallback_and_one_stop_alert(tmp_path, monkeypatch):
    monkeypatch.setattr(
        "daily_commute_service.controller._LOCAL_COMMUTE_FILE",
        tmp_path / "commute.json",
    )
    monkeypatch.setenv("RAILRADAR_API_KEY", "rg_test_key")
    headers = {"X-User-Id": "commute-user"}

    created = _create_sample_train(headers, notify_stops=[1])
    live_payload = {
        "data": {
            "trainNumber": "11030",
            "currentStation": {"code": "SLI", "name": "Sangli", "delayMinutes": 0},
        }
    }
    sched_payload = {
        "data": {
            "trainName": "Koyna Express",
            "route": SAMPLE_ROUTE,
        }
    }
    mock_http = _make_mock_http([_make_resp(200, live_payload), _make_resp(200, sched_payload)])

    with patch("daily_commute_service.controller.httpx.Client", return_value=mock_http):
        live_res = client.get(
            f"/api/v1/users/me/commute-trains/{created['commuteId']}/live",
            headers=headers,
        )

    assert live_res.status_code == 200
    body = live_res.json()
    assert body["stopsBeforeSource"] == 1
    assert body["alertTriggered"] is True
    assert "1 station before" in body["alertHeadline"]
    assert "On time" in body["statusMessage"]
    assert mock_http.__enter__.return_value.get.call_count == 2


def test_live_status_upstream_error_returns_502(tmp_path, monkeypatch):
    monkeypatch.setattr(
        "daily_commute_service.controller._LOCAL_COMMUTE_FILE",
        tmp_path / "commute.json",
    )
    monkeypatch.setenv("RAILRADAR_API_KEY", "rg_test_key")
    headers = {"X-User-Id": "commute-user"}

    created = _create_sample_train(headers)
    mock_http = _make_mock_http(_make_resp(503, {}))

    with patch("daily_commute_service.controller.httpx.Client", return_value=mock_http):
        live_res = client.get(
            f"/api/v1/users/me/commute-trains/{created['commuteId']}/live",
            headers=headers,
        )

    assert live_res.status_code == 502


def test_evaluate_stops_at_source_passed_and_name_only_match():
    at_src = evaluate_stops_before_source(
        {"currentStation": {"code": "BVQ", "name": "Bhilavdi", "delayMinutes": 0}, "route": SAMPLE_ROUTE},
        "Bhilavdi (BVQ)",
        [2, 1],
        "11030",
        "Koyna Express",
    )
    assert at_src[3] == 0
    assert at_src[4] is False
    assert "has reached" in at_src[6]

    passed = evaluate_stops_before_source(
        {"currentStation": {"code": "PUNE", "name": "Pune Jn", "delayMinutes": 5}, "route": SAMPLE_ROUTE},
        "Bhilavdi (BVQ)",
        [2, 1],
        "11030",
        "Koyna Express",
    )
    assert passed[3] == -1
    assert passed[4] is False
    assert "already passed" in passed[6]

    name_only = evaluate_stops_before_source(
        {"currentStation": {"name": "Sangli", "delayMinutes": 0}, "route": SAMPLE_ROUTE},
        "Bhilavdi (BVQ)",
        [2, 1],
        "11030",
        "Koyna Express",
    )
    assert name_only[3] == 1
    assert name_only[4] is True
    assert "1 station before" in name_only[5]


def test_evaluate_real_railradar_current_location_and_non_halts():
    real_payload = {
        "trainNumber": "11030",
        "trainName": "Koyna Express",
        "delayMinutes": 7,
        "currentLocation": {
            "stationCode": "KOP",
            "stationName": "Kolhapur",
            "isHalt": True,
        },
        "route": [
            {"stationCode": "KOP", "stationName": "Kolhapur", "isHalt": True},
            {"stationCode": "GGR", "stationName": "Gur Market", "isHalt": False},
            {"stationCode": "VV", "stationName": "Valivade", "isHalt": True},
            {"stationCode": "RKR", "stationName": "Rukadi", "isHalt": False},
            {"stationCode": "HTK", "stationName": "Hatkanangale", "isHalt": True},
        ],
    }
    res = evaluate_stops_before_source(real_payload, "Hatkanangale (HTK)", [2, 1], "11030", "Koyna Express")
    assert res[0] == "Kolhapur"
    assert res[1] == "KOP"
    assert res[2] == 7
    assert res[3] == 2
    assert res[4] is True
    assert "2 stations before" in res[5]
    assert "7 min late" in res[6]

    nested_sched = {
        "currentLocation": {"stationCode": "KOP", "stationName": "Kolhapur"},
        "delayMinutes": 0,
        "route": [
            {"station": {"code": "KOP", "name": "Kolhapur"}, "isHalt": True},
            {"station": {"code": "VV", "name": "Valivade"}, "isHalt": True},
        ],
    }
    nested_res = evaluate_stops_before_source(nested_sched, "Valivade (VV)", [2, 1], "11030", "Koyna Express")
    assert nested_res[3] == 1
    assert nested_res[4] is True


def test_update_commute_train_and_email_alert_dedupe(tmp_path, monkeypatch):
    monkeypatch.setattr(
        "daily_commute_service.controller._LOCAL_COMMUTE_FILE",
        tmp_path / "commute.json",
    )
    monkeypatch.setenv("RAILRADAR_API_KEY", "rg_test_key")
    headers = {"X-User-Id": "commute-user", "X-User-Email": "rider@example.com"}

    missing = client.put(
        "/api/v1/users/me/commute-trains/cmt_missing",
        json={
            "trainNumber": "12627",
            "trainName": "Karnataka Express",
            "fromStation": "Adoni (AD)",
            "toStation": "New Delhi (NDLS)",
            "departureTime": "00:30",
            "notifyStopsBefore": [2, 1],
        },
        headers=headers,
    )
    assert missing.status_code == 404

    created = _create_sample_train(headers, notify_stops=[2, 1])
    commute_id = created["commuteId"]
    assert created["userEmail"] == "rider@example.com"

    bad_edit = client.put(
        f"/api/v1/users/me/commute-trains/{commute_id}",
        json={
            "trainNumber": "BAD",
            "fromStation": "Sangli (SLI)",
            "toStation": "Pune Jn (PUNE)",
            "departureTime": "10:15",
            "notifyStopsBefore": [1],
        },
        headers=headers,
    )
    assert bad_edit.status_code == 400

    mock_http = _make_mock_http(
        _make_resp(
            200,
            {
                "data": {
                    "trainNumber": "11030",
                    "trainName": "Koyna Express",
                    "currentLocation": {"stationCode": "MRJ", "stationName": "Miraj Jn"},
                    "delayMinutes": 4,
                    "route": SAMPLE_ROUTE,
                }
            },
        )
    )
    with patch("daily_commute_service.controller.httpx.Client", return_value=mock_http):
        first_live = client.get(f"/api/v1/users/me/commute-trains/{commute_id}/live", headers=headers)
        second_live = client.get(f"/api/v1/users/me/commute-trains/{commute_id}/live", headers=headers)

    assert first_live.status_code == 200
    assert first_live.json()["emailAlertSent"] is True
    assert second_live.status_code == 200
    assert second_live.json()["emailAlertSent"] is False

    # Editing resets dedupe key so updated train details can alert again
    edit_res = client.put(
        f"/api/v1/users/me/commute-trains/{commute_id}",
        json={
            "trainNumber": "11030",
            "trainName": "Koyna Express Updated",
            "fromStation": "Bhilavdi (BVQ)",
            "toStation": "Pune Jn (PUNE)",
            "departureTime": "10:05",
            "notifyStopsBefore": [2],
        },
        headers=headers,
    )
    assert edit_res.status_code == 200
    assert edit_res.json()["trainName"] == "Koyna Express Updated"
    assert edit_res.json()["departureTime"] == "10:05"
    assert edit_res.json()["notifyStopsBefore"] == [2]

    with patch("daily_commute_service.controller.httpx.Client", return_value=mock_http):
        after_edit_live = client.get(f"/api/v1/users/me/commute-trains/{commute_id}/live", headers=headers)
    assert after_edit_live.json()["emailAlertSent"] is True


