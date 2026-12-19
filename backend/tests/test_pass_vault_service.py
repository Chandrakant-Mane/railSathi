from datetime import date, timedelta
from pathlib import Path
from unittest.mock import MagicMock

import pytest
from botocore.exceptions import ClientError
from fastapi.testclient import TestClient

from pass_vault_service.app import create_app
from pass_vault_service.config.aws_config import AWSConfig, get_config
from pass_vault_service.controller.pass_controller import get_pass_repository, get_pass_service
from pass_vault_service.repository.impl.local_pass_repository import LocalPassRepository
from pass_vault_service.service.helper.scheduler_helper import SchedulerHelper
from pass_vault_service.service.impl.pass_service_impl import PassServiceImpl


@pytest.fixture()
def local_cfg(tmp_path: Path) -> AWSConfig:
    return AWSConfig(
        app_env="local",
        local_mode=True,
        local_passes_file=str(tmp_path / "passes.json"),
        reminder_hour_ist="08:00",
    )


def _make_client(cfg: AWSConfig, scheduler_helper: SchedulerHelper | None = None) -> tuple[TestClient, LocalPassRepository]:
    app = create_app()
    repo = LocalPassRepository(cfg.local_passes_file)
    sched = scheduler_helper or SchedulerHelper(cfg)
    svc = PassServiceImpl(repository=repo, scheduler_helper=sched)
    app.dependency_overrides[get_config] = lambda: cfg
    app.dependency_overrides[get_pass_repository] = lambda: repo
    app.dependency_overrides[get_pass_service] = lambda: svc
    return TestClient(app), repo


def test_health_and_profile_endpoints(local_cfg: AWSConfig) -> None:
    client, _ = _make_client(local_cfg)
    health = client.get("/health")
    assert health.status_code == 200
    assert health.json()["service"] == "pass_vault_service"

    profile = client.get("/api/v1/users/me")
    assert profile.status_code == 200
    body = profile.json()
    assert body["userId"] == "local-user"
    assert body["irctcLinked"] is True


def test_create_list_edit_delete_pass_and_schedules(local_cfg: AWSConfig) -> None:
    client, repo = _make_client(local_cfg)
    future_date = (date.today() + timedelta(days=10)).isoformat()

    # PASS-01: Create & schedule 3d/1d/morning-of reminders
    create_res = client.post(
        "/api/v1/users/me/passes",
        json={
            "fromStation": "KANJUR MARG",
            "toStation": "KURLA JN.",
            "passType": "Monthly UTS Season",
            "validUntil": future_date,
            "remindOption": "3 days,1 day,Morning-of",
        },
    )
    assert create_res.status_code == 201
    created = create_res.json()
    pass_id = created["passId"]
    assert created["statusLabel"] == "Active"
    assert created["statusTone"] == "success"

    stored = repo.find_by_id("local-user", pass_id)
    assert stored is not None
    assert len(stored.scheduleArns) == 3

    # List passes
    listed = client.get("/api/v1/users/me/passes")
    assert listed.status_code == 200
    assert len(listed.json()) == 1

    # PASS-02: Edit validUntil & remindOption -> resyncs schedules
    new_date = (date.today() + timedelta(days=20)).isoformat()
    edit_res = client.put(
        f"/api/v1/users/me/passes/{pass_id}",
        json={
            "fromStation": "KANJUR MARG",
            "toStation": "KURLA JN.",
            "passType": "Monthly UTS Season",
            "validUntil": new_date,
            "remindOption": "1 day,Morning-of",
        },
    )
    assert edit_res.status_code == 200
    assert edit_res.json()["validUntil"] == new_date
    updated = repo.find_by_id("local-user", pass_id)
    assert updated is not None
    assert len(updated.scheduleArns) == 2

    # PASS-03: Delete pass cleans up repository & schedules
    del_res = client.delete(f"/api/v1/users/me/passes/{pass_id}")
    assert del_res.status_code == 200
    assert repo.find_by_id("local-user", pass_id) is None


def test_expired_pass_skips_reminders(local_cfg: AWSConfig) -> None:
    client, repo = _make_client(local_cfg)
    past_date = (date.today() - timedelta(days=5)).isoformat()

    res = client.post(
        "/api/v1/users/me/passes",
        json={
            "fromStation": "THANE",
            "toStation": "CSMT",
            "passType": "Monthly UTS Season",
            "validUntil": past_date,
            "remindOption": "3 days",
        },
    )
    assert res.status_code == 201
    body = res.json()
    assert body["statusLabel"] == "Expired"
    assert body["statusTone"] == "error"

    stored = repo.find_by_id("local-user", body["passId"])
    assert stored is not None
    assert stored.scheduleArns == []


def test_pass_auto_deleted_two_days_after_expiry(local_cfg: AWSConfig) -> None:
    client, repo = _make_client(local_cfg)
    old_date = (date.today() - timedelta(days=2)).isoformat()

    res = client.post(
        "/api/v1/users/me/passes",
        json={
            "fromStation": "THANE",
            "toStation": "CSMT",
            "passType": "Monthly UTS Season",
            "validUntil": old_date,
        },
    )
    assert res.status_code == 201
    pass_id = res.json()["passId"]

    listed = client.get("/api/v1/users/me/passes")
    assert listed.status_code == 200
    assert listed.json() == []
    assert repo.find_by_id("local-user", pass_id) is None


def test_duplicate_pass_and_pnr_rejected_with_409(local_cfg: AWSConfig) -> None:
    client, _ = _make_client(local_cfg)
    future_date = (date.today() + timedelta(days=15)).isoformat()

    first = client.post(
        "/api/v1/users/me/passes",
        json={
            "fromStation": "BAMANDONGRI",
            "toStation": "BELAPUR C.B.D",
            "passType": "Quarterly UTS Season",
            "validUntil": future_date,
        },
    )
    assert first.status_code == 201

    dup = client.post(
        "/api/v1/users/me/passes",
        json={
            "fromStation": "bamandongri",
            "toStation": "belapur c.b.d",
            "passType": "Quarterly UTS Season",
            "validUntil": future_date,
        },
    )
    assert dup.status_code == 409
    assert dup.json()["errorCode"] == "DUPLICATE_PASS"
    assert dup.json()["existingPassId"] == first.json()["passId"]


def test_invalid_dates_and_same_stations_rejected_with_400(local_cfg: AWSConfig) -> None:
    client, _ = _make_client(local_cfg)

    bad_range = client.post(
        "/api/v1/users/me/passes",
        json={
            "fromStation": "THANE",
            "toStation": "CSMT",
            "passType": "Monthly UTS Season",
            "validFrom": "2026-12-20",
            "validUntil": "2026-12-10",
        },
    )
    assert bad_range.status_code == 400
    assert bad_range.json()["errorCode"] == "INVALID_PASS_DATA"

    same_station = client.post(
        "/api/v1/users/me/passes",
        json={
            "fromStation": "THANE",
            "toStation": "thane",
            "passType": "Monthly UTS Season",
            "validUntil": "2026-12-30",
        },
    )
    assert same_station.status_code == 400
    assert same_station.json()["errorCode"] == "INVALID_PASS_DATA"


def test_sns_scheduler_client_error_handled_gracefully(local_cfg: AWSConfig) -> None:
    aws_cfg = AWSConfig(
        app_env="prod",
        local_mode=False,
        local_passes_file=local_cfg.local_passes_file,
        dynamodb_passes_table="PassesTable",
        sns_topic_arn="arn:aws:sns:ap-south-1:123456789012:topic",
        eventbridge_role_arn="arn:aws:iam::123456789012:role/sched",
    )
    helper = SchedulerHelper(aws_cfg)
    helper._scheduler = MagicMock()
    helper._scheduler.create_schedule.side_effect = ClientError(
        {"Error": {"Code": "InvalidParameterException", "Message": "Sandbox unverified"}},
        "CreateSchedule",
    )

    client, _ = _make_client(local_cfg, scheduler_helper=helper)
    future_date = (date.today() + timedelta(days=10)).isoformat()
    res = client.post(
        "/api/v1/users/me/passes",
        json={
            "fromStation": "DADAR",
            "toStation": "PUNE",
            "passType": "Monthly UTS Season",
            "validUntil": future_date,
        },
    )
    assert res.status_code == 201
