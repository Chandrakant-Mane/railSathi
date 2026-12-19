import json
import logging
import os
import re
from datetime import datetime
from pathlib import Path
from typing import Any, Dict, List, Optional
from uuid import uuid4
from zoneinfo import ZoneInfo

import boto3
import httpx
from botocore.exceptions import BotoCoreError, ClientError
from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field

from pass_vault_service.config.aws_config import AWSConfig, get_config
from pass_vault_service.controller.pass_controller import extract_user_context
from pass_vault_service.service.helper.scheduler_helper import SchedulerHelper

logger = logging.getLogger("daily_commute_service")
router = APIRouter(prefix="/api/v1/users/me/commute-trains", tags=["Daily Commute"])
_IST = ZoneInfo("Asia/Kolkata")
_BACKEND_DIR = Path(__file__).resolve().parents[1]
_LOCAL_COMMUTE_FILE = _BACKEND_DIR / ".local_commute_trains.json"
_CACHED_RAILRADAR_KEY: Optional[str] = None


class CreateCommuteTrainReq(BaseModel):
    trainNumber: str = Field(..., min_length=3, max_length=10)
    trainName: Optional[str] = None
    fromStation: str = Field(..., min_length=2, max_length=80)
    toStation: str = Field(..., min_length=2, max_length=80)
    departureTime: str = Field(..., min_length=3, max_length=20)
    notifyStopsBefore: List[int] = Field(default_factory=lambda: [2, 1])


class CommuteTrainDTO(BaseModel):
    commuteId: str
    trainNumber: str
    trainName: str
    fromStation: str
    toStation: str
    departureTime: str
    notifyStopsBefore: List[int]
    createdAtIst: str
    userEmail: Optional[str] = None


class LiveCommuteStatusRes(BaseModel):
    commuteId: str
    trainNumber: str
    trainName: str
    currentStationName: Optional[str] = None
    currentStationCode: Optional[str] = None
    delayMinutes: int = 0
    stopsBeforeSource: Optional[int] = None
    alertTriggered: bool = False
    alertHeadline: Optional[str] = None
    emailAlertSent: bool = False
    statusMessage: str
    source: str = "railradar"


def _resolve_railradar_api_key(config: AWSConfig) -> str:
    global _CACHED_RAILRADAR_KEY
    env_key = os.getenv("RAILRADAR_API_KEY", "").strip()
    if env_key:
        return env_key
    if _CACHED_RAILRADAR_KEY:
        return _CACHED_RAILRADAR_KEY

    param_name = os.getenv("RAILRADAR_API_KEY_PARAM", "/railsathi/railradar-api-key").strip()
    if param_name and not config.local_mode:
        try:
            ssm = boto3.client("ssm", region_name=config.aws_region)
            resp = ssm.get_parameter(Name=param_name, WithDecryption=True)
            val = resp["Parameter"]["Value"].strip()
            if val:
                _CACHED_RAILRADAR_KEY = val
                return val
        except (ClientError, BotoCoreError, KeyError) as exc:
            logger.warning("Could not load RailRadar API key from SSM: %s", exc)
    return ""


def _read_local_items(user_id: str) -> List[Dict[str, Any]]:
    if not _LOCAL_COMMUTE_FILE.exists():
        return []
    try:
        data = json.loads(_LOCAL_COMMUTE_FILE.read_text(encoding="utf-8"))
        return [item for item in data if item.get("userId") == user_id]
    except Exception:
        return []


def _write_local_all(all_items: List[Dict[str, Any]]) -> None:
    _LOCAL_COMMUTE_FILE.write_text(json.dumps(all_items, indent=2), encoding="utf-8")


def _list_items(user_id: str, config: AWSConfig) -> List[Dict[str, Any]]:
    table_name = os.getenv("DYNAMODB_COMMUTE_TRAINS_TABLE", "").strip()
    if config.local_mode or not table_name:
        return _read_local_items(user_id)
    from boto3.dynamodb.conditions import Key

    table = boto3.resource("dynamodb", region_name=config.aws_region).Table(table_name)
    resp = table.query(KeyConditionExpression=Key("userId").eq(user_id))
    return resp.get("Items", [])


def _save_item(item: Dict[str, Any], config: AWSConfig) -> None:
    table_name = os.getenv("DYNAMODB_COMMUTE_TRAINS_TABLE", "").strip()
    if config.local_mode or not table_name:
        all_items: List[Dict[str, Any]] = []
        if _LOCAL_COMMUTE_FILE.exists():
            try:
                all_items = json.loads(_LOCAL_COMMUTE_FILE.read_text(encoding="utf-8"))
            except Exception:
                all_items = []
        all_items = [
            x
            for x in all_items
            if not (x.get("userId") == item["userId"] and x.get("commuteId") == item["commuteId"])
        ]
        all_items.append(item)
        _write_local_all(all_items)
        return

    table = boto3.resource("dynamodb", region_name=config.aws_region).Table(table_name)
    table.put_item(Item=item)


def _delete_item(user_id: str, commute_id: str, config: AWSConfig) -> None:
    table_name = os.getenv("DYNAMODB_COMMUTE_TRAINS_TABLE", "").strip()
    if config.local_mode or not table_name:
        if not _LOCAL_COMMUTE_FILE.exists():
            return
        all_items = json.loads(_LOCAL_COMMUTE_FILE.read_text(encoding="utf-8"))
        filtered = [
            x
            for x in all_items
            if not (x.get("userId") == user_id and x.get("commuteId") == commute_id)
        ]
        _write_local_all(filtered)
        return

    table = boto3.resource("dynamodb", region_name=config.aws_region).Table(table_name)
    table.delete_item(Key={"userId": user_id, "commuteId": commute_id})


def _station_parts(route_stop: Dict[str, Any]) -> tuple[str, str]:
    nested = route_stop.get("station") if isinstance(route_stop.get("station"), dict) else {}
    code = str(
        route_stop.get("stationCode")
        or route_stop.get("code")
        or nested.get("code")
        or nested.get("stationCode")
        or ""
    ).strip().upper()
    name = str(
        route_stop.get("stationName")
        or route_stop.get("name")
        or nested.get("name")
        or nested.get("stationName")
        or ""
    ).strip().upper()
    return code, name


def _find_station_index(route: List[Dict[str, Any]], user_station: str) -> Optional[int]:
    query = user_station.strip().upper()
    if not query:
        return None
    paren = re.search(r"\(([A-Z0-9]{2,6})\)", query)
    query_code = paren.group(1) if paren else query

    # Pass 1: exact station code match (prevents e.g. 'TAC' matching 'KOTTACHERUVU')
    for idx, stop in enumerate(route):
        code, _ = _station_parts(stop)
        if code and (code == query_code or code == query):
            return idx

    # Pass 2: name substring fallback
    clean_query = re.sub(r"\([^)]*\)", "", query).strip()
    if clean_query:
        for idx, stop in enumerate(route):
            _, name = _station_parts(stop)
            if name and (clean_query in name or name in clean_query):
                return idx
    return None


def _station_matches(route_stop: Dict[str, Any], user_station: str) -> bool:
    code, name = _station_parts(route_stop)
    query = user_station.strip().upper()
    paren = re.search(r"\(([A-Z0-9]{2,6})\)", query)
    query_code = paren.group(1) if paren else query
    if code and (code == query_code or code == query):
        return True
    clean_query = re.sub(r"\([^)]*\)", "", query).strip()
    return bool(clean_query and name and (clean_query in name or name in clean_query))


def evaluate_stops_before_source(
    live_data: Dict[str, Any],
    from_station: str,
    notify_stops: List[int],
    train_number: str,
    train_name: str,
) -> tuple[Optional[str], Optional[str], int, Optional[int], bool, Optional[str], str]:
    current = live_data.get("currentLocation") or live_data.get("currentStation") or {}
    curr_code = str(current.get("stationCode") or current.get("code") or "").strip() or None
    curr_name = str(current.get("stationName") or current.get("name") or "").strip() or None
    raw_delay = current.get("delayMinutes")
    if raw_delay is None:
        raw_delay = live_data.get("delayMinutes")
    delay_min = int(raw_delay or 0)
    route = live_data.get("route") or []

    src_idx = _find_station_index(route, from_station)
    curr_idx = _find_station_index(route, curr_code or curr_name or "")

    stops_before: Optional[int] = None
    if src_idx is not None and curr_idx is not None:
        if curr_idx == src_idx:
            stops_before = 0
        elif curr_idx < src_idx:
            # Count actual halts between current location and boarding station (inclusive of boarding station)
            stops_before = sum(
                1 for stop in route[curr_idx + 1 : src_idx + 1] if stop.get("isHalt", True)
            )
            if stops_before == 0:
                stops_before = src_idx - curr_idx
        else:
            stops_before = -sum(
                1 for stop in route[src_idx + 1 : curr_idx + 1] if stop.get("isHalt", True)
            )
            if stops_before == 0:
                stops_before = src_idx - curr_idx

    label = f"{train_number} {train_name}".strip()
    if stops_before is not None and stops_before in notify_stops and stops_before > 0:
        station_text = f"{curr_name} ({curr_code})" if curr_name and curr_code else (curr_name or curr_code or "nearby station")
        unit = "station" if stops_before == 1 else "stations"
        headline = f"Hurry! Train {label} is {stops_before} {unit} before {from_station}"
        msg = f"Currently at {station_text}" + (f" • Running {delay_min} min late" if delay_min > 0 else " • On time")
        return curr_name, curr_code, delay_min, stops_before, True, headline, msg

    if stops_before is not None and stops_before == 0:
        return curr_name, curr_code, delay_min, 0, False, None, f"Train {label} has reached {from_station}."
    if stops_before is not None and stops_before < 0:
        return curr_name, curr_code, delay_min, stops_before, False, None, f"Train {label} has already passed {from_station}."
    if curr_name or curr_code:
        loc = f"{curr_name} ({curr_code})" if curr_name and curr_code else (curr_name or curr_code)
        return curr_name, curr_code, delay_min, stops_before, False, None, f"Live at {loc}" + (f" (+{delay_min}m)" if delay_min > 0 else " (On time)")
    return None, None, delay_min, None, False, None, "Live location not yet reported by RailRadar."


def _resolve_user_email(request: Request, claims: dict, config: AWSConfig) -> Optional[str]:
    email = str(claims.get("email") or "").strip().lower()
    if email:
        return email
    if config.local_mode:
        hdr_email = str(request.headers.get("X-User-Email") or "").strip().lower()
        if hdr_email:
            return hdr_email
    return None


def _dto_from_item(item: Dict[str, Any]) -> CommuteTrainDTO:
    allowed = {
        "commuteId",
        "trainNumber",
        "trainName",
        "fromStation",
        "toStation",
        "departureTime",
        "notifyStopsBefore",
        "createdAtIst",
        "userEmail",
    }
    return CommuteTrainDTO(**{k: v for k, v in item.items() if k in allowed})


def _send_commute_email_alert(
    config: AWSConfig,
    user_id: str,
    user_email: Optional[str],
    subject: str,
    message: str,
) -> bool:
    if config.local_mode or not config.sns_topic_arn:
        logger.info(
            "[LOCAL] Commute email alert for user=%s email=%s | %s | %s",
            user_id,
            user_email or "(not provided)",
            subject,
            message,
        )
        return True
    try:
        sns = boto3.client("sns", region_name=config.aws_region)
        sns.publish(
            TopicArn=config.sns_topic_arn,
            Subject=subject[:100],
            Message=message,
            MessageAttributes={
                "userId": {"DataType": "String", "StringValue": user_id},
            },
        )
        logger.info("Published commute SNS alert for user=%s (%s)", user_id, subject)
        return True
    except (ClientError, BotoCoreError) as exc:
        logger.warning("Failed publishing commute SNS alert for user=%s: %s", user_id, exc)
        return False


@router.get("", response_model=List[CommuteTrainDTO])
def list_commute_trains(
    request: Request,
    config: AWSConfig = Depends(get_config),
) -> List[CommuteTrainDTO]:
    user_id, _ = extract_user_context(request, config)
    items = _list_items(user_id, config)
    items.sort(key=lambda x: x.get("createdAtIst", ""), reverse=True)
    return [_dto_from_item(item) for item in items]


@router.post("", response_model=CommuteTrainDTO, status_code=201)
def add_commute_train(
    body: CreateCommuteTrainReq,
    request: Request,
    config: AWSConfig = Depends(get_config),
) -> CommuteTrainDTO:
    user_id, claims = extract_user_context(request, config)
    train_no = body.trainNumber.strip()
    if not re.match(r"^\d{4,6}$", train_no):
        raise HTTPException(status_code=400, detail="Enter a valid 5-digit train number.")

    user_email = _resolve_user_email(request, claims, config)
    if user_email:
        SchedulerHelper(config).ensure_email_subscription(user_id, user_email)

    notify_stops = sorted({s for s in body.notifyStopsBefore if s in (1, 2)}, reverse=True) or [2, 1]
    item: Dict[str, Any] = {
        "userId": user_id,
        "commuteId": f"cmt_{uuid4().hex[:10]}",
        "trainNumber": train_no,
        "trainName": (body.trainName or f"Train {train_no}").strip(),
        "fromStation": body.fromStation.strip(),
        "toStation": body.toStation.strip(),
        "departureTime": body.departureTime.strip(),
        "notifyStopsBefore": notify_stops,
        "createdAtIst": datetime.now(_IST).isoformat(),
    }
    if user_email:
        item["userEmail"] = user_email
    _save_item(item, config)
    return _dto_from_item(item)


@router.put("/{commute_id}", response_model=CommuteTrainDTO)
def update_commute_train(
    commute_id: str,
    body: CreateCommuteTrainReq,
    request: Request,
    config: AWSConfig = Depends(get_config),
) -> CommuteTrainDTO:
    user_id, claims = extract_user_context(request, config)
    items = _list_items(user_id, config)
    existing = next((x for x in items if x.get("commuteId") == commute_id), None)
    if not existing:
        raise HTTPException(status_code=404, detail="Commute train not found.")

    train_no = body.trainNumber.strip()
    if not re.match(r"^\d{4,6}$", train_no):
        raise HTTPException(status_code=400, detail="Enter a valid 5-digit train number.")

    user_email = _resolve_user_email(request, claims, config) or existing.get("userEmail")
    if user_email:
        SchedulerHelper(config).ensure_email_subscription(user_id, user_email)

    notify_stops = sorted({s for s in body.notifyStopsBefore if s in (1, 2)}, reverse=True) or [2, 1]
    updated: Dict[str, Any] = {
        "userId": user_id,
        "commuteId": commute_id,
        "trainNumber": train_no,
        "trainName": (body.trainName or f"Train {train_no}").strip(),
        "fromStation": body.fromStation.strip(),
        "toStation": body.toStation.strip(),
        "departureTime": body.departureTime.strip(),
        "notifyStopsBefore": notify_stops,
        "createdAtIst": existing.get("createdAtIst") or datetime.now(_IST).isoformat(),
    }
    if user_email:
        updated["userEmail"] = user_email
    # Clear lastAlertSentKey on edit so updated train/station can send fresh email alerts
    _save_item(updated, config)
    return _dto_from_item(updated)


@router.delete("/{commute_id}")
def delete_commute_train(
    commute_id: str,
    request: Request,
    config: AWSConfig = Depends(get_config),
) -> dict:
    user_id, _ = extract_user_context(request, config)
    _delete_item(user_id, commute_id, config)
    return {"deleted": True, "commuteId": commute_id}


@router.get("/{commute_id}/live", response_model=LiveCommuteStatusRes)
def get_live_commute_status(
    commute_id: str,
    request: Request,
    config: AWSConfig = Depends(get_config),
) -> LiveCommuteStatusRes:
    user_id, claims = extract_user_context(request, config)
    items = _list_items(user_id, config)
    target = next((x for x in items if x.get("commuteId") == commute_id), None)
    if not target:
        raise HTTPException(status_code=404, detail="Commute train not found.")

    api_key = _resolve_railradar_api_key(config)
    train_no = target["trainNumber"]
    train_name = target.get("trainName") or f"Train {train_no}"
    if not api_key:
        return LiveCommuteStatusRes(
            commuteId=commute_id,
            trainNumber=train_no,
            trainName=train_name,
            statusMessage="Add RAILRADAR_API_KEY (from railradar.in) to enable live train tracking.",
            source="unconfigured",
        )

    base_url = os.getenv("RAILRADAR_BASE_URL", "https://api.railradar.in").rstrip("/")
    headers = {"Authorization": f"Bearer {api_key}"}

    try:
        with httpx.Client(timeout=10.0) as client:
            live_resp = client.get(f"{base_url}/v1/trains/{train_no}/live", headers=headers)
            if live_resp.status_code != 200:
                raise HTTPException(
                    status_code=502,
                    detail=f"RailRadar returned HTTP {live_resp.status_code} for train {train_no}.",
                )
            live_json = live_resp.json()
            live_data = live_json.get("data") if isinstance(live_json, dict) and "data" in live_json else live_json
            if not isinstance(live_data, dict):
                live_data = {}

            if not live_data.get("route"):
                sched_resp = client.get(
                    f"{base_url}/v1/trains/{train_no}?haltsOnly=true",
                    headers=headers,
                )
                if sched_resp.status_code == 200:
                    sched_json = sched_resp.json()
                    sched_data = sched_json.get("data") if isinstance(sched_json, dict) and "data" in sched_json else sched_json
                    if isinstance(sched_data, dict) and sched_data.get("route"):
                        live_data["route"] = sched_data["route"]
                        if sched_data.get("trainName"):
                            train_name = str(sched_data["trainName"])
    except httpx.HTTPError as exc:
        raise HTTPException(status_code=502, detail=f"RailRadar connection error: {exc}") from exc

    resolved_name = str(live_data.get("trainName") or train_name)
    curr_name, curr_code, delay_min, stops_before, triggered, headline, msg = evaluate_stops_before_source(
        live_data=live_data,
        from_station=target["fromStation"],
        notify_stops=[int(s) for s in target.get("notifyStopsBefore", [2, 1])],
        train_number=train_no,
        train_name=resolved_name,
    )

    email_sent = False
    if triggered and stops_before is not None and headline:
        today_ist = datetime.now(_IST).date().isoformat()
        dedupe_key = f"{today_ist}:{stops_before}"
        if target.get("lastAlertSentKey") != dedupe_key:
            recipient_email = _resolve_user_email(request, claims, config) or target.get("userEmail")
            if recipient_email:
                SchedulerHelper(config).ensure_email_subscription(user_id, recipient_email)
            email_body = (
                f"{headline}\n\n"
                f"Train: {train_no} {resolved_name}\n"
                f"Route: {target['fromStation']} -> {target['toStation']} (Dep {target['departureTime']})\n"
                f"Status: {msg}\n"
            )
            email_sent = _send_commute_email_alert(
                config=config,
                user_id=user_id,
                user_email=recipient_email,
                subject=headline,
                message=email_body,
            )
            if email_sent:
                target["lastAlertSentKey"] = dedupe_key
                if recipient_email:
                    target["userEmail"] = recipient_email
                _save_item(target, config)

    return LiveCommuteStatusRes(
        commuteId=commute_id,
        trainNumber=train_no,
        trainName=resolved_name,
        currentStationName=curr_name,
        currentStationCode=curr_code,
        delayMinutes=delay_min,
        stopsBeforeSource=stops_before,
        alertTriggered=triggered,
        alertHeadline=headline,
        emailAlertSent=email_sent,
        statusMessage=msg,
        source="railradar",
    )
