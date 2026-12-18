"""Core business logic for RailRadar & Availability Service (LLD 4)."""

from __future__ import annotations

import time
from datetime import datetime, timedelta
from typing import Any, Optional
from zoneinfo import ZoneInfo

from railradar_service.config.rail_config import RailConfig
from railradar_service.entity.rail_cache_entity import (
    AlternateTrain,
    DemoOverrideRequest,
    EvaluateTripRequest,
    JourneyEvaluateResponse,
    LegInput,
    LiveTrainStatusResponse,
    NextTrainsListResponse,
    PnrPassengerStatus,
    PnrStatusResponse,
    RailCacheEntity,
    RouteGeometryResponse,
    StationNode,
    TrainLegResponse,
)
from railradar_service.exception.global_exception_handler import (
    RailServiceError,
    UpstreamRailRadarError,
)
from railradar_service.repository.interfaces.i_rail_cache_repository import (
    IRailCacheRepository,
)
from railradar_service.service.interfaces.i_rail_service import IRailService
from railradar_service.service.interfaces.i_railradar_client import IRailRadarClient


class RailServiceImpl(IRailService):
    def __init__(
        self,
        config: RailConfig,
        railradar_client: IRailRadarClient,
        cache_repo: IRailCacheRepository,
    ) -> None:
        self.config = config
        self.client = railradar_client
        self.cache = cache_repo
        self.tz = ZoneInfo(config.app_timezone)

    def _now_ist(self) -> datetime:
        return datetime.now(self.tz)

    def _parse_time_ist(self, raw: str, base_date: Optional[datetime] = None) -> datetime:
        cleaned = raw.strip()
        if "T" in cleaned:
            dt = datetime.fromisoformat(cleaned.replace("Z", "+00:00"))
            return dt.astimezone(self.tz) if dt.tzinfo else dt.replace(tzinfo=self.tz)

        ref = base_date or self._now_ist()
        for fmt in ("%H:%M", "%H:%M:%S"):
            try:
                parsed = datetime.strptime(cleaned, fmt)
                return ref.replace(
                    hour=parsed.hour,
                    minute=parsed.minute,
                    second=parsed.second,
                    microsecond=0,
                )
            except ValueError:
                continue
        raise RailServiceError(
            "INVALID_TIME_FORMAT",
            f"Time '{raw}' must be HH:MM or ISO-8601.",
            status_code=400,
        )

    def _format_duration(self, minutes: int) -> str:
        hours, mins = divmod(max(0, minutes), 60)
        return f"{hours:02d}h {mins:02d}m"

    def _walk_buffer_minutes(self, walk_pace: str) -> int:
        if walk_pace == "SOLO_LIGHT":
            return self.config.walk_buffer_solo_min
        if walk_pace == "FAMILY_HEAVY":
            return self.config.walk_buffer_family_min
        return self.config.walk_buffer_standard_min

    def _risk_from_buffer(self, buffer_min: int) -> tuple[str, str]:
        if buffer_min < 0:
            return "MISSED", "Missed"
        if buffer_min <= self.config.critical_margin_min:
            return "HIGH_RISK", "High Risk"
        if buffer_min <= self.config.safe_margin_min + 10:
            return "MODERATE_RISK", "Moderate Risk"
        return "SAFE", "Safe"

    def _put_cache(
        self, cache_key: str, cache_type: str, payload: dict[str, Any], ttl_seconds: int
    ) -> None:
        now_epoch = int(time.time())
        self.cache.put(
            RailCacheEntity(
                cacheKey=cache_key,
                cacheType=cache_type,  # type: ignore[arg-type]
                payload=payload,
                updatedAtEpoch=now_epoch,
                ttlEpoch=now_epoch + ttl_seconds,
            )
        )

    async def lookup_pnr(self, pnr: str) -> PnrStatusResponse:
        cleaned = pnr.strip()
        if not cleaned.isdigit() or len(cleaned) != 10:
            raise RailServiceError(
                "INVALID_PNR", "PNR must be a 10-digit numeric string.", status_code=400
            )

        cache_key = f"PNR:{cleaned}"
        cached = self.cache.get(cache_key)
        if cached:
            return PnrStatusResponse(**cached.payload)

        try:
            raw = await self.client.get_pnr_status(cleaned)
        except UpstreamRailRadarError as exc:
            stale = self.cache.get(cache_key, ignore_ttl=True)
            if stale:
                data = dict(stale.payload)
                data["source"] = "cache_fallback"
                return PnrStatusResponse(**data)
            raise exc

        data = raw.get("data") or {}
        train = data.get("train") or {}
        src = data.get("reservationStation") or train.get("source") or {}
        dst = train.get("destination") or {}

        # Strip passenger PII (name, age, gender) before storing or returning
        passengers = [
            PnrPassengerStatus(
                passengerNumber=int(p.get("passengerNumber", idx + 1)),
                bookingStatus=str(p.get("bookingStatus", "")),
                currentStatus=str(p.get("currentStatus", "")),
                coachId=p.get("coachId"),
                berthNumber=p.get("berthNumber"),
                berthType=p.get("berthType"),
                status=str(p.get("status", "UNKNOWN")),
            )
            for idx, p in enumerate(data.get("passengers") or [])
        ]

        result = PnrStatusResponse(
            pnrNumber=str(data.get("pnrNumber", cleaned)),
            trainNumber=str(train.get("number", "")),
            trainName=str(train.get("name", "")),
            fromCode=str(src.get("code", "")),
            fromName=str(src.get("name", "")),
            toCode=str(dst.get("code", "")),
            toName=str(dst.get("name", "")),
            journeyDate=str(data.get("journeyDate", "")),
            classCode=str(data.get("classCode", "")),
            quota=str(data.get("quota", "")),
            chartStatus=str(data.get("chartStatus", "")),
            chartingStatusMessage=str(data.get("chartingStatusMessage", "")),
            passengers=passengers,
            source="railradar",
        )
        self._put_cache(
            cache_key, "PNR", result.model_dump(), self.config.cache_ttl_seconds
        )
        return result

    async def get_live_train_status(
        self,
        train_no: str,
        date: Optional[str] = None,
        sim_mode: Optional[str] = None,
    ) -> LiveTrainStatusResponse:
        train_clean = train_no.strip()
        if not train_clean:
            raise RailServiceError("INVALID_TRAIN_NO", "Train number is required.", 400)

        cache_key = f"LIVE:{train_clean}:{date or 'today'}"
        override = self.cache.get(f"DEMO_OVERRIDE:TRAIN:{train_clean}")

        cached = self.cache.get(cache_key)
        if cached:
            resp = LiveTrainStatusResponse(**cached.payload)
            if override:
                resp.delayMinutes = int(override.payload["delayMinutes"])
                resp.dataSource = "DEMO_OVERRIDE"
            return resp

        try:
            raw = await self.client.get_live_train(train_clean, date=date)
        except UpstreamRailRadarError:
            stale = self.cache.get(cache_key, ignore_ttl=True)
            if stale:
                resp = LiveTrainStatusResponse(**stale.payload)
                resp.dataSource = "CACHE"
                if override:
                    resp.delayMinutes = int(override.payload["delayMinutes"])
                    resp.dataSource = "DEMO_OVERRIDE"
                return resp

            # NFR-07 / RAIL-04: graceful fallback to phone GPS ETA
            return LiveTrainStatusResponse(
                trainNo=train_clean,
                trainName=f"Train {train_clean}",
                startDate=date or self._now_ist().strftime("%Y-%m-%d"),
                status="FALLBACK_GPS",
                isLive=False,
                delayMinutes=int(override.payload["delayMinutes"]) if override else 0,
                currentStationCode="GPS",
                currentStationName="Phone GPS Fallback",
                lastUpdatedAt=self._now_ist().isoformat(),
                dataSource="DEMO_OVERRIDE" if override else "FALLBACK_GPS",
            )

        data = raw.get("data") or {}
        train = data.get("train") or {}
        cur = data.get("currentLocation") or {}
        nxt = data.get("nextHalt") or {}

        delay_min = int(data.get("delayMinutes") or 0)
        data_source: str = "RAILRADAR"
        if override:
            delay_min = int(override.payload["delayMinutes"])
            data_source = "DEMO_OVERRIDE"

        result = LiveTrainStatusResponse(
            trainNo=str(data.get("trainNumber", train_clean)),
            trainName=str(data.get("trainName") or train.get("name") or f"Train {train_clean}"),
            startDate=str(data.get("startDate") or self._now_ist().strftime("%Y-%m-%d")),
            status=str(data.get("status", "UNKNOWN")),
            isLive=bool(data.get("isLive", False)),
            delayMinutes=delay_min,
            currentStationCode=str(cur.get("stationCode", "")),
            currentStationName=str(cur.get("stationName", "")),
            nextStationCode=str(nxt.get("stationCode", "")),
            nextStationName=str(nxt.get("stationName", "")),
            platform=str(cur.get("platform") or nxt.get("platform") or ""),
            currentLat=cur.get("lat") or (train.get("source") or {}).get("lat"),
            currentLon=cur.get("lng") or (train.get("source") or {}).get("lng"),
            avgSpeedKmh=float(train.get("avgSpeed") or 0.0),
            lastUpdatedAt=str(data.get("lastUpdatedAt") or self._now_ist().isoformat()),
            dataSource=data_source,  # type: ignore[arg-type]
        )

        # Cache raw RailRadar response without demo override baked in
        to_cache = result.model_copy(update={"dataSource": "RAILRADAR", "delayMinutes": int(data.get("delayMinutes") or 0)})
        self._put_cache(
            cache_key, "LIVE", to_cache.model_dump(), self.config.cache_ttl_seconds
        )
        return result

    async def get_route_geometry(self, train_no: str) -> RouteGeometryResponse:
        train_clean = train_no.strip()
        cache_key = f"ROUTE:{train_clean}"
        cached = self.cache.get(cache_key)
        if cached:
            return RouteGeometryResponse(**cached.payload)

        raw_route = await self.client.get_train_route(train_clean)
        data = raw_route.get("data") or {}
        stops = data.get("stops") or []
        geojson = data.get("geojson") or {}
        coords_lng_lat = (geojson.get("geometry") or {}).get("coordinates") or []

        # Convert GeoJSON [lng, lat] -> Leaflet [lat, lon]
        all_coords: list[tuple[float, float]] = [
            (float(pt[1]), float(pt[0])) for pt in coords_lng_lat if len(pt) >= 2
        ]

        live = await self.get_live_train_status(train_clean)
        current_pos: tuple[float, float]
        if live.currentLat is not None and live.currentLon is not None:
            current_pos = (float(live.currentLat), float(live.currentLon))
        elif all_coords:
            current_pos = all_coords[0]
        elif stops:
            current_pos = (float(stops[0]["lat"]), float(stops[0]["lng"]))
        else:
            current_pos = (20.5937, 78.9629)

        # Split polyline into completed vs upcoming at nearest point to current_pos
        split_idx = 0
        if all_coords:
            split_idx = min(
                range(len(all_coords)),
                key=lambda i: (all_coords[i][0] - current_pos[0]) ** 2
                + (all_coords[i][1] - current_pos[1]) ** 2,
            )
        completed = all_coords[: split_idx + 1] if all_coords else []
        upcoming = all_coords[split_idx:] if all_coords else []

        stations: list[StationNode] = []
        total = len(stops)
        for idx, st in enumerate(stops):
            code = str(st.get("code", ""))
            if idx == 0:
                role = "ORIGIN"
            elif idx == total - 1:
                role = "DESTINATION"
            elif code and code == live.currentStationCode:
                role = "CURRENT"
            else:
                role = "INTERMEDIATE"

            stations.append(
                StationNode(
                    code=code,
                    name=str(st.get("name", code)),
                    lat=float(st["lat"]),
                    lon=float(st["lng"]),
                    role=role,  # type: ignore[arg-type]
                )
            )

        result = RouteGeometryResponse(
            trainNo=train_clean,
            completedCoords=completed,
            upcomingCoords=upcoming,
            stations=stations,
            currentPosition=current_pos,
        )
        self._put_cache(
            cache_key, "ROUTE", result.model_dump(), self.config.route_cache_ttl_seconds
        )
        return result

    async def get_next_trains(
        self,
        from_station: str,
        to_station: str,
        after_epoch: Optional[int] = None,
        after_hhmm: Optional[str] = None,
        filter_mode: str = "ALL",
    ) -> NextTrainsListResponse:
        from_code = from_station.strip().upper()
        to_code = to_station.strip().upper()
        if not from_code or not to_code:
            raise RailServiceError(
                "INVALID_STATIONS", "Both 'from' and 'to' station codes are required.", 400
            )

        if after_epoch is not None:
            # Handle JS millisecond timestamps as well as seconds
            epoch_sec = after_epoch / 1000.0 if after_epoch > 10_000_000_000 else float(after_epoch)
            after_dt = datetime.fromtimestamp(epoch_sec, tz=self.tz)
        elif after_hhmm:
            after_dt = self._parse_time_ist(after_hhmm)
        else:
            after_dt = self._now_ist()

        date_str = after_dt.strftime("%Y-%m-%d")
        after_label = after_dt.strftime("%H:%M")

        cache_key = f"BETWEEN:{from_code}:{to_code}:{date_str}"
        cached = self.cache.get(cache_key)
        raw: Optional[dict[str, Any]] = cached.payload if cached else None

        if raw is None:
            try:
                raw = await self.client.get_trains_between(from_code, to_code, date=date_str)
                self._put_cache(
                    cache_key, "BETWEEN", raw, self.config.cache_ttl_seconds
                )
            except UpstreamRailRadarError as exc:
                stale = self.cache.get(cache_key, ignore_ttl=True)
                if stale:
                    raw = stale.payload
                else:
                    raise exc

        data = raw.get("data") or {}
        from_info = data.get("from") or {}
        to_info = data.get("to") or {}
        trains_raw = data.get("trains") or []

        alternates: list[AlternateTrain] = []
        for item in trains_raw:
            tr = item.get("train") or {}
            frm = item.get("from") or {}
            to = item.get("to") or {}
            live = item.get("live") or {}

            dep_str = str(frm.get("departure") or "00:00")
            arr_str = str(to.get("arrival") or "00:00")
            dep_dt = self._parse_time_ist(dep_str, base_date=after_dt)

            if dep_dt < after_dt:
                continue

            delay_min = int(live.get("delayMinutes") or 0)
            live_type = str(live.get("type") or "")
            is_on_time = delay_min <= 0 and live_type != "delayed"
            status_label = (
                f"+{delay_min}m late"
                if delay_min > 0
                else ("Not started" if live_type == "not-running" else "On time")
            )

            if filter_mode == "ONTIME" and not is_on_time:
                continue

            duration_min = int(item.get("duration") or 0)
            alternates.append(
                AlternateTrain(
                    trainNo=str(tr.get("number", "")),
                    trainName=str(tr.get("name", "")),
                    departsTime=dep_str,
                    platform=str(frm.get("platform") or "TBD"),
                    arrivesTime=arr_str,
                    durationLabel=self._format_duration(duration_min),
                    statusLabel=status_label,
                    isOnTime=is_on_time,
                    isDirect=True,
                    highlighted=len(alternates) == 0,
                )
            )

        return NextTrainsListResponse(
            fromStation=str(from_info.get("name") or from_code),
            toStation=str(to_info.get("name") or to_code),
            afterTimeLabel=after_label,
            trains=alternates,
        )

    async def set_demo_override(self, request: DemoOverrideRequest) -> dict[str, Any]:
        payload = request.model_dump()
        self._put_cache(f"DEMO_OVERRIDE:TRIP:{request.tripId}", "DEMO_OVERRIDE", payload, 3600)
        if request.trainNo:
            self._put_cache(
                f"DEMO_OVERRIDE:TRAIN:{request.trainNo}", "DEMO_OVERRIDE", payload, 3600
            )
        return payload

    def _validate_multi_leg(self, leg1: LegInput, leg2: LegInput) -> tuple[datetime, datetime]:
        """FR-11 / RAIL-03: Validate junction station match and chronological departure."""
        leg1_to = (leg1.toCode or leg1.toStation).strip().upper()
        leg2_from = (leg2.fromCode or leg2.fromStation).strip().upper()
        if leg1_to != leg2_from:
            raise RailServiceError(
                "INVALID_CONNECTION",
                f"Invalid Connection — Junction stations mismatch ({leg1_to} != {leg2_from}).",
                status_code=400,
            )

        leg1_arr = self._parse_time_ist(leg1.scheduledArrival)
        leg2_dep = self._parse_time_ist(leg2.scheduledDeparture)
        if leg2_dep <= leg1_arr:
            raise RailServiceError(
                "INVALID_CONNECTION",
                "Invalid Connection — Leg 2 departure must be after Leg 1 arrival.",
                status_code=400,
            )
        return leg1_arr, leg2_dep

    async def evaluate_trip(
        self, trip_id: str, request: Optional[EvaluateTripRequest] = None
    ) -> JourneyEvaluateResponse:
        req = request or EvaluateTripRequest()
        cache_key = f"TRIP:{trip_id}"
        if req.leg1 is None:
            cached_trip = self.cache.get(cache_key, ignore_ttl=True)
            if not cached_trip:
                raise RailServiceError(
                    "TRIP_NOT_FOUND",
                    f"Trip '{trip_id}' details are required to evaluate connection risk.",
                    status_code=404,
                )
            req = EvaluateTripRequest(**cached_trip.payload)
        else:
            self._put_cache(cache_key, "TRIP", req.model_dump(), 86400)

        assert req.leg1 is not None
        leg1 = req.leg1
        leg2 = req.leg2

        # Check demo override for tripId
        trip_override = self.cache.get(f"DEMO_OVERRIDE:TRIP:{trip_id}")
        override_delay = (
            req.leg1DelayOverrideMin
            if req.leg1DelayOverrideMin is not None
            else (int(trip_override.payload["delayMinutes"]) if trip_override else None)
        )

        live1 = await self.get_live_train_status(leg1.trainNo)
        leg1_delay = override_delay if override_delay is not None else live1.delayMinutes
        leg1_arr_dt = self._parse_time_ist(leg1.scheduledArrival)
        leg1_est_dt = leg1_arr_dt + timedelta(minutes=leg1_delay)

        leg1_res = TrainLegResponse(
            legNumber=1,
            trainNo=leg1.trainNo,
            trainName=leg1.trainName or live1.trainName,
            pnr=leg1.pnr or req.pnr,
            platform=leg1.platform or live1.platform,
            fromStation=leg1.fromStation,
            fromCode=(leg1.fromCode or leg1.fromStation[:4]).upper(),
            toStation=leg1.toStation,
            toCode=(leg1.toCode or leg1.toStation[:4]).upper(),
            scheduledDeparture=leg1.scheduledDeparture,
            scheduledArrival=leg1.scheduledArrival,
            estimatedTime=leg1_est_dt.strftime("%H:%M"),
            delayMinutes=leg1_delay,
            statusLabel=f"+{leg1_delay}m late" if leg1_delay > 0 else "On time",
            onboarded=leg1.onboarded,
        )

        leg2_res: Optional[TrainLegResponse] = None
        leg2_polling_status: str = "NOT_APPLICABLE"
        walk_buffer = self._walk_buffer_minutes(req.walkPace)

        if leg2 is not None:
            _, leg2_dep_dt = self._validate_multi_leg(leg1, leg2)

            # FR-10 Smart Polling: only poll RailRadar for Leg 2 within T-60 mins
            poll_window_start = leg2_dep_dt - timedelta(
                minutes=self.config.leg2_poll_window_minutes
            )
            now_ist = self._now_ist()
            if now_ist >= poll_window_start:
                live2 = await self.get_live_train_status(leg2.trainNo)
                leg2_delay = live2.delayMinutes
                leg2_status_label = f"+{leg2_delay}m late" if leg2_delay > 0 else "On time"
                leg2_platform = leg2.platform or live2.platform
                leg2_name = leg2.trainName or live2.trainName
                leg2_polling_status = "POLLED"
            else:
                leg2_delay = 0
                leg2_status_label = "SCHEDULED"
                leg2_platform = leg2.platform
                leg2_name = leg2.trainName or f"Train {leg2.trainNo}"
                leg2_polling_status = "SCHEDULED"

            leg2_est_dep_dt = leg2_dep_dt + timedelta(minutes=leg2_delay)
            raw_margin_min = int((leg2_est_dep_dt - leg1_est_dt).total_seconds() // 60)
            buffer_min = raw_margin_min - walk_buffer

            leg2_res = TrainLegResponse(
                legNumber=2,
                trainNo=leg2.trainNo,
                trainName=leg2_name,
                pnr=leg2.pnr or req.pnr,
                platform=leg2_platform,
                fromStation=leg2.fromStation,
                fromCode=(leg2.fromCode or leg2.fromStation[:4]).upper(),
                toStation=leg2.toStation,
                toCode=(leg2.toCode or leg2.toStation[:4]).upper(),
                scheduledDeparture=leg2.scheduledDeparture,
                scheduledArrival=leg2.scheduledArrival,
                estimatedTime=leg2_est_dep_dt.strftime("%H:%M"),
                delayMinutes=leg2_delay,
                statusLabel=leg2_status_label,
                onboarded=leg2.onboarded,
            )
        else:
            buffer_min = max(0, 40 - leg1_delay)

        risk_level, risk_label = self._risk_from_buffer(buffer_min)
        title = (
            f"{leg1_res.trainNo} {leg1_res.trainName} -> {leg2_res.trainNo} {leg2_res.trainName}"
            if leg2_res
            else f"{leg1_res.trainNo} {leg1_res.trainName}"
        )
        corridor = (
            f"{leg1_res.fromStation} -> {leg2_res.toStation} • Via {leg1_res.toStation}"
            if leg2_res
            else f"{leg1_res.fromStation} -> {leg1_res.toStation}"
        )

        return JourneyEvaluateResponse(
            tripId=trip_id,
            title=title,
            corridorSummary=corridor,
            pnr=req.pnr or leg1_res.pnr,
            riskLevel=risk_level,  # type: ignore[arg-type]
            riskLabel=risk_label,
            transferBufferMin=buffer_min,
            transferStation=leg1_res.toStation,
            transferStationCode=leg1_res.toCode,
            walkPace=req.walkPace,
            liveSpeedKmh=live1.avgSpeedKmh,
            liveDelayMinutes=leg1_delay,
            updatedAgoLabel="Updated just now",
            dataSourceLabel=f"{live1.dataSource} • Updated just now",
            leg1=leg1_res,
            leg2=leg2_res,
            leg2PollingStatus=leg2_polling_status,  # type: ignore[arg-type]
        )
