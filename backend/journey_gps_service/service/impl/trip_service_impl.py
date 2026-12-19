import json
import re
from datetime import date, datetime, timedelta
from typing import Any, List, Optional
from uuid import uuid4
from zoneinfo import ZoneInfo

import boto3

from journey_gps_service.config.app_config import AppConfig, get_config
from journey_gps_service.dto.gps_update_dto import (
    AwakeAckRes,
    CreateTripReq,
    GpsUpdateReq,
    GpsUpdateRes,
    TrackingMode,
)
from journey_gps_service.entity.trip_entity import (
    JourneyDTO,
    TrainLegDTO,
    TripEntity,
)
from journey_gps_service.exception.custom_exception import (
    TripErrorCode,
    TripException,
)
from journey_gps_service.repository.interfaces.i_trip_repository import ITripRepository
from journey_gps_service.service.helper.haversine_helper import (
    compute_eta_mins,
    estimate_dead_reckoning_distance_km,
    haversine_distance_km,
)
from journey_gps_service.service.interfaces.i_trip_service import ITripService

IST = ZoneInfo("Asia/Kolkata")


def _extract_station_code(station_name: str) -> str:
    text = (station_name or "").strip().upper()
    match = re.search(r"\(([A-Z0-9]{2,6})\)", text)
    if match:
        return match.group(1)
    cleaned = re.sub(r"[^A-Z0-9]", "", text)
    return cleaned[:4] or "STN"


def _extract_journey_date(raw_dt: str) -> Optional[date]:
    text = (raw_dt or "").strip()
    if not text:
        return None
    normalized = re.sub(r"\bSept\b", "Sep", text, flags=re.IGNORECASE)
    for fmt in ("%d-%b-%Y %H:%M", "%H:%M %d-%b-%Y", "%Y-%m-%d %H:%M", "%d-%b-%Y", "%Y-%m-%d"):
        try:
            return datetime.strptime(normalized, fmt).date()
        except ValueError:
            continue
    match = re.search(r"(\d{1,2}-[A-Za-z]{3}-\d{4})", normalized)
    if match:
        try:
            return datetime.strptime(match.group(1), "%d-%b-%Y").date()
        except ValueError:
            pass
    return None


def _parse_datetime(raw: Optional[str], epoch: Optional[int], fallback: datetime) -> datetime:
    if raw:
        dt = datetime.fromisoformat(raw.replace("Z", "+00:00"))
        return dt if dt.tzinfo else dt.replace(tzinfo=IST)
    if epoch is not None:
        epoch_sec = epoch / 1000.0 if epoch > 1e11 else float(epoch)
        return datetime.fromtimestamp(epoch_sec, tz=IST)
    return fallback


def _entity_to_dto(entity: TripEntity) -> JourneyDTO:
    return JourneyDTO(
        **entity.model_dump(
            exclude={
                "userId",
                "journeyEndDate",
                "ttlEpoch",
                "createdAtIst",
                "destLat",
                "destLng",
                "bufferType",
                "bufferValue",
                "isAwake",
                "emergencyContact",
                "lastLat",
                "lastLng",
                "lastSpeedKmh",
                "lastGpsAt",
                "alarmTriggeredAt",
                "escalationSent",
            }
        )
    )


class TripServiceImpl(ITripService):
    """Implements Trip CRUD, 2nd-day auto-cleanup, Haversine GPS tracking, Dead-Reckoning, and SNS escalation."""

    def __init__(
        self,
        repository: ITripRepository,
        config: Optional[AppConfig] = None,
        sns_client: Optional[Any] = None,
    ) -> None:
        self._repo = repository
        self._config = config or get_config()
        self._sns = sns_client

    def _get_sns_client(self) -> Any:
        if self._sns is None:
            self._sns = boto3.client("sns", region_name=self._config.aws_region)
        return self._sns

    def create_trip(self, user_id: str, req: CreateTripReq) -> JourneyDTO:
        t = req.ticket
        now_ist = datetime.now(IST)
        trip_id = f"trip-{t.trainNo.strip()}-{uuid4().hex[:6]}"
        pnr_val = t.pnr.strip() or "N/A"

        leg1 = TrainLegDTO(
            legNumber=1,
            trainNo=t.trainNo.strip(),
            trainName=t.trainName.strip() or f"Train {t.trainNo.strip()}",
            pnr=pnr_val,
            platform=t.platform.strip(),
            fromStation=t.fromStation.strip(),
            fromCode=_extract_station_code(t.fromStation),
            toStation=t.toStation.strip(),
            toCode=_extract_station_code(t.toStation),
            scheduledDeparture=t.departureTime.strip() or "TBD",
            scheduledArrival=t.arrivalTime.strip() or "TBD",
            estimatedTime=t.arrivalTime.strip() or "TBD",
            delayMinutes=0,
            statusLabel="Scheduled",
        )

        leg2: Optional[TrainLegDTO] = None
        if t.hasConnectingLeg and t.leg2TrainNo.strip():
            leg2_from = t.leg2FromStation.strip() or t.toStation.strip()
            leg2_to = t.leg2ToStation.strip() or "Destination"
            leg2 = TrainLegDTO(
                legNumber=2,
                trainNo=t.leg2TrainNo.strip(),
                trainName=t.leg2TrainName.strip() or f"Train {t.leg2TrainNo.strip()}",
                pnr=pnr_val,
                platform=t.leg2Platform.strip(),
                fromStation=leg2_from,
                fromCode=_extract_station_code(leg2_from),
                toStation=leg2_to,
                toCode=_extract_station_code(leg2_to),
                scheduledDeparture=t.leg2DepartureTime.strip() or "TBD",
                scheduledArrival=t.leg2ArrivalTime.strip() or "TBD",
                estimatedTime=t.leg2ArrivalTime.strip() or "TBD",
                delayMinutes=0,
                statusLabel="Scheduled",
            )

        extra_legs: List[TrainLegDTO] = []
        for idx, extra in enumerate(t.additionalLegs):
            if not extra.trainNo.strip():
                continue
            from_st = extra.fromStation.strip() or "Origin"
            to_st = extra.toStation.strip() or "Destination"
            extra_legs.append(
                TrainLegDTO(
                    legNumber=idx + 3,
                    trainNo=extra.trainNo.strip(),
                    trainName=extra.trainName.strip() or f"Train {extra.trainNo.strip()}",
                    pnr=extra.pnr.strip() or pnr_val,
                    platform=extra.platform.strip(),
                    fromStation=from_st,
                    fromCode=_extract_station_code(from_st),
                    toStation=to_st,
                    toCode=_extract_station_code(to_st),
                    scheduledDeparture=extra.departureTime.strip() or "TBD",
                    scheduledArrival=extra.arrivalTime.strip() or "TBD",
                    estimatedTime=extra.arrivalTime.strip() or "TBD",
                    delayMinutes=0,
                    statusLabel="Scheduled",
                )
            )

        last_leg = extra_legs[-1] if extra_legs else (leg2 or leg1)
        end_date = _extract_journey_date(last_leg.scheduledArrival) or _extract_journey_date(
            last_leg.scheduledDeparture
        )
        ttl_epoch: Optional[int] = None
        end_date_str: Optional[str] = None
        if end_date:
            end_date_str = end_date.isoformat()
            ttl_dt = datetime.combine(end_date + timedelta(days=2), datetime.min.time(), tzinfo=IST)
            ttl_epoch = int(ttl_dt.timestamp())

        title = (
            f"{leg1.trainNo} {leg1.trainName} → {last_leg.trainNo} {last_leg.trainName}"
            if leg2
            else f"{leg1.trainNo} {leg1.trainName}"
        )
        corridor = (
            f"{leg1.fromStation} → {last_leg.toStation} • Via {leg1.toStation}"
            if leg2
            else f"{leg1.fromStation} → {leg1.toStation}"
        )

        entity = TripEntity(
            userId=user_id,
            tripId=trip_id,
            title=title,
            corridorSummary=corridor,
            pnr=pnr_val,
            riskLevel="SAFE",
            riskLabel="Scheduled",
            transferBufferMin=30,
            transferStation=leg1.toStation,
            transferStationCode=leg1.toCode,
            walkPace=req.walkPace,
            wakeLeadMin=req.wakeLeadMin if req.wakeLeadMin is not None else 20,
            liveSpeedKmh=0.0,
            liveDelayMinutes=0,
            updatedAgoLabel="Saved just now",
            dataSourceLabel="Ticket OCR • Saved",
            leg1=leg1,
            leg2=leg2,
            additionalLegs=extra_legs,
            journeyEndDate=end_date_str,
            ttlEpoch=ttl_epoch,
            createdAtIst=now_ist.isoformat(),
            destLat=req.destLat if req.destLat is not None else 18.5289,
            destLng=req.destLng if req.destLng is not None else 73.8744,
            bufferType=req.bufferType or ("TIME" if req.wakeLeadMin is not None else "TIME_15M"),
            bufferValue=(
                req.bufferValue
                if req.bufferValue is not None
                else float(req.wakeLeadMin if req.wakeLeadMin is not None else 20)
            ),
            isAwake=False,
            emergencyContact=req.emergencyContact,
        )
        saved = self._repo.save(entity)
        return _entity_to_dto(saved)

    def list_trips(self, user_id: str) -> List[JourneyDTO]:
        today_ist = datetime.now(IST).date()
        entities = self._repo.find_by_user(user_id)
        active: List[JourneyDTO] = []
        for entity in entities:
            if entity.journeyEndDate:
                end_dt = date.fromisoformat(entity.journeyEndDate)
                created_dt = (
                    datetime.fromisoformat(entity.createdAtIst).date()
                    if entity.createdAtIst
                    else today_ist
                )
                # For historical/test tickets (>7 days old when uploaded), keep for 2 days from upload
                if end_dt < created_dt - timedelta(days=7):
                    if today_ist >= created_dt + timedelta(days=2):
                        self._repo.delete(user_id, entity.tripId)
                        continue
                elif today_ist >= end_dt + timedelta(days=2):
                    self._repo.delete(user_id, entity.tripId)
                    continue
            active.append(_entity_to_dto(entity))
        return active

    def get_trip(self, user_id: str, trip_id: str) -> JourneyDTO:
        entity = self._repo.find_by_id(user_id, trip_id)
        if not entity:
            raise TripException(
                TripErrorCode.TRIP_NOT_FOUND,
                f"Trip '{trip_id}' not found.",
            )
        return _entity_to_dto(entity)

    def delete_trip(self, user_id: str, trip_id: str) -> None:
        self._repo.delete(user_id, trip_id)

    def delete_leg(self, user_id: str, trip_id: str, leg_number: int) -> None:
        entity = self._repo.find_by_id(user_id, trip_id)
        if not entity:
            return
        all_legs = [
            entity.leg1,
            *([entity.leg2] if entity.leg2 else []),
            *entity.additionalLegs,
        ]
        remaining = [leg for leg in all_legs if leg.legNumber != leg_number]
        if not remaining:
            self._repo.delete(user_id, trip_id)
            return

        for idx, leg in enumerate(remaining):
            leg.legNumber = idx + 1

        leg1 = remaining[0]
        leg2 = remaining[1] if len(remaining) > 1 else None
        extra_legs = remaining[2:] if len(remaining) > 2 else []
        last_leg = extra_legs[-1] if extra_legs else (leg2 or leg1)

        end_date = _extract_journey_date(last_leg.scheduledArrival) or _extract_journey_date(
            last_leg.scheduledDeparture
        )
        ttl_epoch: Optional[int] = None
        end_date_str: Optional[str] = None
        if end_date:
            end_date_str = end_date.isoformat()
            ttl_dt = datetime.combine(end_date + timedelta(days=2), datetime.min.time(), tzinfo=IST)
            ttl_epoch = int(ttl_dt.timestamp())

        entity.leg1 = leg1
        entity.leg2 = leg2
        entity.additionalLegs = extra_legs
        entity.pnr = leg1.pnr
        entity.transferStation = leg1.toStation
        entity.transferStationCode = leg1.toCode
        entity.title = (
            f"{leg1.trainNo} {leg1.trainName} → {last_leg.trainNo} {last_leg.trainName}"
            if leg2
            else f"{leg1.trainNo} {leg1.trainName}"
        )
        entity.corridorSummary = (
            f"{leg1.fromStation} → {last_leg.toStation} • Via {leg1.toStation}"
            if leg2
            else f"{leg1.fromStation} → {leg1.toStation}"
        )
        entity.journeyEndDate = end_date_str
        entity.ttlEpoch = ttl_epoch
        self._repo.save(entity)

    def ingest_gps(
        self,
        user_id: str,
        trip_id: str,
        req: GpsUpdateReq,
        now_dt: Optional[datetime] = None,
    ) -> GpsUpdateRes:
        entity = self._repo.find_by_id(user_id, trip_id)
        if not entity:
            raise TripException(TripErrorCode.TRIP_NOT_FOUND, f"Trip '{trip_id}' not found.")

        current_dt = now_dt or datetime.now(IST)
        ping_dt = _parse_datetime(req.timestamp, req.capturedAtEpoch, current_dt)
        lng = float(req.lng)

        raw_distance_km = haversine_distance_km(req.lat, lng, entity.destLat, entity.destLng)
        mode = TrackingMode.GPS
        distance_km = raw_distance_km

        is_poor_accuracy = (
            req.accuracyMeters is not None
            and req.accuracyMeters > self._config.gps_poor_accuracy_m
        )
        elapsed_mins = 0.0
        if entity.lastGpsAt:
            last_dt = _parse_datetime(entity.lastGpsAt, None, current_dt)
            elapsed_mins = max(0.0, (ping_dt - last_dt).total_seconds() / 60.0)

        is_stale = bool(
            entity.lastGpsAt and elapsed_mins > self._config.gps_stale_threshold_mins
        )

        if is_stale or is_poor_accuracy:
            mode = TrackingMode.DEAD_RECKONING
            if is_stale and entity.lastLat is not None and entity.lastLng is not None:
                last_dist_km = haversine_distance_km(
                    entity.lastLat, entity.lastLng, entity.destLat, entity.destLng
                )
                est_speed = (
                    entity.lastSpeedKmh if entity.lastSpeedKmh is not None else req.speedKmh
                )
                est_dist_km = estimate_dead_reckoning_distance_km(
                    last_dist_km, est_speed, elapsed_mins / 60.0
                )
                distance_km = min(raw_distance_km, est_dist_km)

        effective_speed = (
            req.speedKmh
            if req.speedKmh > 0
            else (entity.lastSpeedKmh or 0.0 if mode == TrackingMode.DEAD_RECKONING else 0.0)
        )
        eta_mins = compute_eta_mins(distance_km, effective_speed)

        trigger_alarm = self._should_trigger_alarm(entity, distance_km, eta_mins, mode)

        entity.lastLat = req.lat
        entity.lastLng = lng
        entity.lastSpeedKmh = req.speedKmh
        entity.liveSpeedKmh = req.speedKmh
        entity.lastGpsAt = ping_dt.isoformat(timespec="seconds")

        if trigger_alarm and not entity.alarmTriggeredAt:
            entity.alarmTriggeredAt = current_dt.isoformat(timespec="seconds")

        escalation_triggered = self._evaluate_escalation(entity, current_dt)
        self._repo.save(entity)

        return GpsUpdateRes(
            etaMins=eta_mins,
            distanceKm=distance_km,
            mode=mode,
            triggerAlarm=trigger_alarm,
            escalationTriggered=escalation_triggered,
        )

    def _should_trigger_alarm(
        self,
        entity: TripEntity,
        distance_km: float,
        eta_mins: Optional[float],
        mode: TrackingMode,
    ) -> bool:
        if entity.isAwake:
            return False

        if entity.bufferType in ("DIST", "DIST_2KM"):
            dist_limit = entity.bufferValue if entity.bufferValue is not None else 2.0
            return distance_km <= dist_limit

        early_mins = (
            self._config.dead_reckoning_early_mins
            if mode == TrackingMode.DEAD_RECKONING
            else 0
        )
        lead_mins = (
            entity.bufferValue
            if entity.bufferValue is not None
            else float(entity.wakeLeadMin)
        )
        return eta_mins is not None and eta_mins <= (lead_mins + early_mins)

    def _evaluate_escalation(self, entity: TripEntity, current_dt: datetime) -> bool:
        if entity.isAwake or not entity.alarmTriggeredAt or entity.escalationSent:
            return False

        alarm_dt = _parse_datetime(entity.alarmTriggeredAt, None, current_dt)
        elapsed_secs = (current_dt - alarm_dt).total_seconds()
        if elapsed_secs <= self._config.alarm_escalation_seconds:
            return False

        payload = {
            "eventType": "WAKEUP_ESCALATION",
            "userId": entity.userId,
            "tripId": entity.tripId,
            "destStation": entity.leg1.toStation,
            "emergencyContact": entity.emergencyContact,
        }
        if self._config.sns_emergency_topic_arn:
            self._get_sns_client().publish(
                TopicArn=self._config.sns_emergency_topic_arn,
                Message=json.dumps(payload),
                Subject=f"RailSaathi Wake-Up Escalation: {entity.leg1.toStation}",
            )
        entity.escalationSent = True
        return True

    def acknowledge_awake(self, user_id: str, trip_id: str) -> AwakeAckRes:
        entity = self._repo.find_by_id(user_id, trip_id)
        if not entity:
            raise TripException(TripErrorCode.TRIP_NOT_FOUND, f"Trip '{trip_id}' not found.")
        entity.isAwake = True
        self._repo.save(entity)
        return AwakeAckRes(tripId=entity.tripId, userId=entity.userId)
