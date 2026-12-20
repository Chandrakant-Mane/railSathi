import re
from datetime import date, datetime, timedelta
from typing import List, Optional
from uuid import uuid4
from zoneinfo import ZoneInfo

from journey_gps_service.config.app_config import AppConfig, get_config
from journey_gps_service.dto.gps_update_dto import (
    AwakeAckRes,
    CreateTripReq,
    GpsUpdateReq,
    GpsUpdateRes,
    TrackingMode,
    TrackingStatusRes,
    UpdateAlarmReq,
    UpdateAlarmRes,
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

_STATION_COORDS: dict[str, tuple[float, float]] = {
    "CSMT": (18.9398, 72.8355),
    "MUMBAI": (18.9398, 72.8355),
    "THANE": (19.1860, 72.9756),
    "PUNE": (18.5289, 73.8744),
    "SANGLI": (16.8524, 74.5815),
    "SLI": (16.8524, 74.5815),
    "KOLHAPUR": (16.7050, 74.2433),
    "KOP": (16.7050, 74.2433),
    "BELAGAVI": (15.8497, 74.4977),
    "BGM": (15.8497, 74.4977),
    "HUBBALLI": (15.3647, 75.1240),
    "UBL": (15.3647, 75.1240),
    "DELHI": (28.6419, 77.2194),
    "NDLS": (28.6419, 77.2194),
    "BENGALURU": (12.9781, 77.5697),
    "SBC": (12.9781, 77.5697),
}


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


def _resolve_station_coords(
    station_name: str,
    station_code: str,
    explicit_lat: Optional[float] = None,
    explicit_lng: Optional[float] = None,
) -> tuple[float, float]:
    if explicit_lat is not None and explicit_lng is not None:
        return explicit_lat, explicit_lng
    upper_name = (station_name or "").upper()
    upper_code = (station_code or "").upper()
    if upper_code in _STATION_COORDS:
        return _STATION_COORDS[upper_code]
    for key, coords in _STATION_COORDS.items():
        if key in upper_name:
            return coords
    return (18.5289, 73.8744)


def _resolve_active_leg(
    legs: List[TrainLegDTO], requested_leg_number: Optional[int] = None
) -> TrainLegDTO:
    if requested_leg_number is not None:
        for leg in legs:
            if leg.legNumber == requested_leg_number:
                return leg
    for leg in legs:
        if leg.onboarded:
            return leg
    return legs[0]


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
                "lastLat",
                "lastLng",
                "lastSpeedKmh",
                "lastGpsAt",
                "lastEtaMins",
                "lastDistanceKm",
                "trackingMode",
                "triggerAlarm",
            }
        )
    )


class TripServiceImpl(ITripService):
    """Implements Trip CRUD, active-leg alarm config, Haversine ETA, and Dead-Reckoning."""

    def __init__(
        self,
        repository: ITripRepository,
        config: Optional[AppConfig] = None,
    ) -> None:
        self._repo = repository
        self._config = config or get_config()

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

        all_legs = [leg1, *([leg2] if leg2 else []), *extra_legs]
        active_leg = _resolve_active_leg(all_legs)
        dest_lat, dest_lng = _resolve_station_coords(
            active_leg.toStation, active_leg.toCode, req.destLat, req.destLng
        )
        wake_lead = req.wakeLeadMin if req.wakeLeadMin is not None else 20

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
            wakeLeadMin=wake_lead,
            activeLegNumber=active_leg.legNumber,
            destStation=active_leg.toStation,
            destLat=dest_lat,
            destLng=dest_lng,
            isAwake=False,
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

    def update_alarm(
        self, user_id: str, trip_id: str, req: UpdateAlarmReq
    ) -> UpdateAlarmRes:
        entity = self._repo.find_by_id(user_id, trip_id)
        if not entity:
            raise TripException(TripErrorCode.TRIP_NOT_FOUND, f"Trip '{trip_id}' not found.")

        all_legs = [
            entity.leg1,
            *([entity.leg2] if entity.leg2 else []),
            *entity.additionalLegs,
        ]
        active_leg = _resolve_active_leg(all_legs, req.activeLegNumber)
        dest_lat, dest_lng = _resolve_station_coords(
            active_leg.toStation, active_leg.toCode, req.destLat, req.destLng
        )

        entity.activeLegNumber = active_leg.legNumber
        entity.destStation = active_leg.toStation
        entity.destLat = dest_lat
        entity.destLng = dest_lng
        entity.wakeLeadMin = req.wakeLeadMin
        entity.alarmMode = req.alarmMode
        if req.wakeStopsBefore is not None:
            entity.wakeStopsBefore = req.wakeStopsBefore
        entity.isAwake = False
        entity.triggerAlarm = False
        self._repo.save(entity)

        return UpdateAlarmRes(
            tripId=entity.tripId,
            activeLegNumber=entity.activeLegNumber,
            destStation=entity.destStation,
            destLat=entity.destLat,
            destLng=entity.destLng,
            wakeLeadMin=entity.wakeLeadMin,
            alarmMode=entity.alarmMode,
            wakeStopsBefore=entity.wakeStopsBefore,
            isAwake=entity.isAwake,
        )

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

        early_mins = (
            self._config.dead_reckoning_early_mins
            if mode == TrackingMode.DEAD_RECKONING
            else 0
        )
        trigger_alarm = (
            entity.alarmMode == "TIME"
            and not entity.isAwake
            and eta_mins is not None
            and eta_mins <= (entity.wakeLeadMin + early_mins)
        )

        entity.lastLat = req.lat
        entity.lastLng = lng
        entity.lastSpeedKmh = req.speedKmh
        entity.liveSpeedKmh = req.speedKmh
        entity.lastGpsAt = ping_dt.isoformat(timespec="seconds")
        entity.lastEtaMins = eta_mins
        entity.lastDistanceKm = distance_km
        entity.trackingMode = mode.value
        entity.triggerAlarm = trigger_alarm
        self._repo.save(entity)

        return GpsUpdateRes(
            etaMins=eta_mins,
            distanceKm=distance_km,
            mode=mode,
            triggerAlarm=trigger_alarm,
        )

    def acknowledge_awake(self, user_id: str, trip_id: str) -> AwakeAckRes:
        entity = self._repo.find_by_id(user_id, trip_id)
        if not entity:
            raise TripException(TripErrorCode.TRIP_NOT_FOUND, f"Trip '{trip_id}' not found.")
        entity.isAwake = True
        entity.triggerAlarm = False
        self._repo.save(entity)
        return AwakeAckRes(tripId=entity.tripId, userId=entity.userId)

    def get_tracking_status(self, user_id: str, trip_id: str) -> TrackingStatusRes:
        entity = self._repo.find_by_id(user_id, trip_id)
        if not entity:
            raise TripException(TripErrorCode.TRIP_NOT_FOUND, f"Trip '{trip_id}' not found.")

        stops_before: Optional[int] = None
        curr_station_name: Optional[str] = None
        trigger_alarm = entity.triggerAlarm

        if entity.alarmMode == "STATION" and not entity.isAwake:
            all_legs = [
                entity.leg1,
                *([entity.leg2] if entity.leg2 else []),
                *entity.additionalLegs,
            ]
            active_leg = _resolve_active_leg(all_legs, entity.activeLegNumber)
            stops_before, curr_station_name = self._evaluate_station_alarm(
                train_no=active_leg.trainNo,
                dest_station=entity.destStation or active_leg.toStation,
                dest_code=active_leg.toCode,
            )
            if stops_before is not None and 0 <= stops_before <= entity.wakeStopsBefore:
                trigger_alarm = True
                entity.triggerAlarm = True
                self._repo.save(entity)

        return TrackingStatusRes(
            tripId=entity.tripId,
            destStation=entity.destStation or entity.leg1.toStation,
            wakeLeadMin=entity.wakeLeadMin,
            alarmMode=entity.alarmMode,
            wakeStopsBefore=entity.wakeStopsBefore,
            stopsBeforeDest=stops_before,
            currentStationName=curr_station_name,
            isAwake=entity.isAwake,
            triggerAlarm=trigger_alarm,
            etaMins=entity.lastEtaMins,
            distanceKm=entity.lastDistanceKm,
            mode=entity.trackingMode,
        )

    def _evaluate_station_alarm(
        self, train_no: str, dest_station: str, dest_code: str
    ) -> tuple[Optional[int], Optional[str]]:
        """Query RailRadar live location to count remaining halts before destination."""
        import os
        import httpx

        from daily_commute_service.controller import (
            _resolve_railradar_api_key,
            evaluate_stops_before_source,
        )

        api_key = _resolve_railradar_api_key(self._config)
        if not api_key:
            return None, None
        base_url = os.getenv("RAILRADAR_BASE_URL", "https://api.railradar.in").rstrip("/")
        try:
            with httpx.Client(timeout=6.0) as client:
                resp = client.get(
                    f"{base_url}/v1/trains/{train_no}/live",
                    headers={"Authorization": f"Bearer {api_key}"},
                )
            if resp.status_code != 200:
                return None, None
            payload = resp.json()
            data = payload.get("data") if isinstance(payload, dict) else None
            if not isinstance(data, dict):
                return None, None

            target_query = f"{dest_station} ({dest_code})" if dest_code else dest_station
            curr_name, _, _, stops_before, _, _, _ = evaluate_stops_before_source(
                live_data=data,
                from_station=target_query,
                notify_stops=[1, 2, 3],
                train_number=train_no,
                train_name=str(data.get("trainName") or f"Train {train_no}"),
            )
            return stops_before, curr_name
        except Exception:
            return None, None
