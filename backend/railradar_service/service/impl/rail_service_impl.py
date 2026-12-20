"""Core business logic for RailRadar & Availability Service (LLD 4)."""

from __future__ import annotations

import time
from datetime import datetime, timedelta
from typing import Any, Callable, Optional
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
    ScheduleStopResponse,
    StationNode,
    TrainLegResponse,
    TrainScheduleResponse,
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
        trip_lookup: Optional[Callable[[str], Optional[EvaluateTripRequest]]] = None,
    ) -> None:
        self.config = config
        self.client = railradar_client
        self.cache = cache_repo
        self.trip_lookup = trip_lookup
        self.tz = ZoneInfo(config.app_timezone)

    def _now_ist(self) -> datetime:
        return datetime.now(self.tz)

    def _parse_time_ist(self, raw: str, base_date: Optional[datetime] = None) -> datetime:
        cleaned = raw.strip()
        if "T" in cleaned:
            dt = datetime.fromisoformat(cleaned.replace("Z", "+00:00"))
            return dt.astimezone(self.tz) if dt.tzinfo else dt.replace(tzinfo=self.tz)

        ref = base_date or self._now_ist()
        for fmt in ("%H:%M", "%H:%M:%S", "%H:%M %d-%b-%Y", "%d-%b-%Y %H:%M", "%Y-%m-%d %H:%M"):
            try:
                parsed = datetime.strptime(cleaned, fmt)
                if fmt in ("%H:%M", "%H:%M:%S"):
                    return ref.replace(
                        hour=parsed.hour,
                        minute=parsed.minute,
                        second=parsed.second,
                        microsecond=0,
                    )
                return parsed.replace(tzinfo=self.tz)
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

    def _shift_hhmm(self, hhmm: str, delay_min: int) -> str:
        if not hhmm:
            return ""
        try:
            dt = self._parse_time_ist(hhmm) + timedelta(minutes=delay_min)
            return dt.strftime("%H:%M")
        except Exception:
            return hhmm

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
        if buffer_min <= self.config.safe_margin_min + self.config.moderate_extra_margin_min:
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

    async def _search_station_code_force(self, raw_station: str) -> str:
        """Force lookup via RailRadar station search (cached)."""
        cleaned = raw_station.strip()
        upper = cleaned.upper()
        cache_key = f"STATION_CODE:{upper}"
        cached = self.cache.get(cache_key)
        if cached and cached.payload.get("code"):
            return str(cached.payload["code"]).upper()
        try:
            raw = await self.client.search_stations(cleaned)
            results = raw.get("data") or []
            if isinstance(results, list) and results:
                chosen = next(
                    (
                        item
                        for item in results
                        if str(item.get("name", "")).strip().upper() == upper
                        or str(item.get("code", "")).strip().upper() == upper
                    ),
                    results[0],
                )
                code = str(chosen.get("code", "")).strip().upper()
                if code:
                    self._put_cache(
                        cache_key,
                        "STATION",
                        {"code": code, "name": str(chosen.get("name", cleaned))},
                        self.config.station_cache_ttl_seconds,
                    )
                    return code
        except UpstreamRailRadarError:
            pass
        return upper

    async def _resolve_station_code(self, raw_station: str) -> str:
        """Resolve a station name (e.g. 'Belapur CBD') to its Indian Railways code (e.g. 'BEPR')."""
        cleaned = raw_station.strip()
        if not cleaned:
            raise RailServiceError(
                "INVALID_STATIONS", "Station name or code cannot be empty.", 400
            )
        upper = cleaned.upper()

        # Only skip search when caller passed an explicit ALL-CAPS code (e.g. BEPR, NEU, PUNE, CSMT)
        # Mixed-case names like "Nerul", "Thane", "Dadar" always resolve via station search.
        is_explicit_code = (
            cleaned == upper
            and upper.isalpha()
            and 2 <= len(upper) <= 4
            and " " not in upper
        )
        if is_explicit_code:
            return upper

        # Check cached station resolution
        cache_key = f"STATION_CODE:{upper}"
        cached = self.cache.get(cache_key)
        if cached and cached.payload.get("code"):
            return str(cached.payload["code"]).upper()

        try:
            raw = await self.client.search_stations(cleaned)
            results = raw.get("data") or []
            if isinstance(results, list) and results:
                chosen = next(
                    (
                        item
                        for item in results
                        if str(item.get("name", "")).strip().upper() == upper
                        or str(item.get("code", "")).strip().upper() == upper
                    ),
                    results[0],
                )
                code = str(chosen.get("code", "")).strip().upper()
                if code:
                    self._put_cache(
                        cache_key,
                        "STATION",
                        {"code": code, "name": str(chosen.get("name", cleaned))},
                        self.config.station_cache_ttl_seconds,
                    )
                    return code
        except UpstreamRailRadarError:
            stale = self.cache.get(cache_key, ignore_ttl=True)
            if stale and stale.payload.get("code"):
                return str(stale.payload["code"]).upper()

        raise RailServiceError(
            "STATION_NOT_FOUND",
            f"Could not resolve station '{raw_station}' to a valid station code.",
            status_code=400,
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

        run_status = str(data.get("status", "UNKNOWN")).lower()
        loc_status = str(cur.get("status", "")).lower()
        is_moving = run_status == "running" and loc_status not in (
            "at-station",
            "not-started",
            "arrived",
            "completed",
        )

        live_speed_kmh = 0.0
        if is_moving:
            now_epoch = time.time()
            dist_km = cur.get("distanceFromOriginKm")
            sample_key = f"SPEED_SAMPLE:{train_clean}"
            prev_sample = self.cache.get(sample_key, ignore_ttl=True)

            estimated_speed: Optional[float] = None
            if dist_km is not None:
                dist_val = float(dist_km)
                if prev_sample:
                    prev_dist = float(prev_sample.payload.get("distKm", dist_val))
                    prev_ts = float(prev_sample.payload.get("tsEpoch", now_epoch))
                    delta_hours = (now_epoch - prev_ts) / 3600.0
                    delta_km = dist_val - prev_dist
                    if (
                        delta_hours >= (self.config.speed_min_delta_seconds / 3600.0)
                        and delta_km > 0
                    ):
                        estimated_speed = min(
                            self.config.speed_max_kmh, round(delta_km / delta_hours, 1)
                        )
                self._put_cache(
                    sample_key,
                    "SPEED_SAMPLE",
                    {"distKm": dist_val, "tsEpoch": now_epoch},
                    self.config.speed_sample_ttl_seconds,
                )

            live_speed_kmh = float(
                cur.get("speedKmh")
                or data.get("speedKmh")
                or estimated_speed
                or train.get("avgSpeed")
                or 0.0
            )

        result = LiveTrainStatusResponse(
            trainNo=str(data.get("trainNumber", train_clean)),
            trainName=str(
                data.get("trainName") or train.get("name") or f"Train {train_clean}"
            ),
            startDate=str(data.get("startDate") or self._now_ist().strftime("%Y-%m-%d")),
            status=str(data.get("status", "UNKNOWN")),
            isLive=bool(data.get("isLive", False)),
            delayMinutes=delay_min,
            currentStationCode=str(cur.get("stationCode", "")),
            currentStationName=str(cur.get("stationName", "")),
            nextStationCode=str(nxt.get("stationCode", "")),
            nextStationName=str(nxt.get("stationName", "")),
            platform=str(cur.get("platform") or nxt.get("platform") or ""),
            currentLat=cur.get("lat"),
            currentLon=cur.get("lng"),
            avgSpeedKmh=live_speed_kmh,
            lastUpdatedAt=str(data.get("lastUpdatedAt") or self._now_ist().isoformat()),
            dataSource=data_source,  # type: ignore[arg-type]
        )

        # Cache raw RailRadar response without demo override baked in
        to_cache = result.model_copy(
            update={
                "dataSource": "RAILRADAR",
                "delayMinutes": int(data.get("delayMinutes") or 0),
            }
        )
        self._put_cache(
            cache_key, "LIVE", to_cache.model_dump(), self.config.cache_ttl_seconds
        )
        return result

    async def _get_static_route(
        self, train_clean: str, to_clean: str
    ) -> tuple[list[dict[str, Any]], list[tuple[float, float]], list[dict[str, Any]]]:
        """Cache ONLY static route stops & coordinates (never live train position)."""
        static_key = f"STATIC_ROUTE:{train_clean}:{to_clean or 'FULL'}"
        cached = self.cache.get(static_key)
        if cached:
            stops = cached.payload.get("stops") or []
            full_stops = cached.payload.get("fullStops") or stops
            coords_raw = cached.payload.get("coords") or []
            return stops, [(float(p[0]), float(p[1])) for p in coords_raw], full_stops

        raw_route = await self.client.get_train_route(train_clean)
        data = raw_route.get("data") or {}
        full_stops = data.get("stops") or []
        stops = list(full_stops)
        geojson = data.get("geojson") or {}
        coords_lng_lat = (geojson.get("geometry") or {}).get("coordinates") or []

        # Convert GeoJSON [lng, lat] -> Leaflet [lat, lon]
        all_coords: list[tuple[float, float]] = [
            (float(pt[1]), float(pt[0])) for pt in coords_lng_lat if len(pt) >= 2
        ]

        if to_clean and stops:
            match_idx = next(
                (
                    i
                    for i, st in enumerate(stops)
                    if str(st.get("code", "")).upper() == to_clean
                    or to_clean in str(st.get("name", "")).upper()
                ),
                None,
            )
            if match_idx is not None:
                stops = stops[: match_idx + 1]
                dest_lat = float(stops[-1]["lat"])
                dest_lon = float(stops[-1]["lng"])
                if all_coords:
                    end_coord_idx = min(
                        range(len(all_coords)),
                        key=lambda i: (all_coords[i][0] - dest_lat) ** 2
                        + (all_coords[i][1] - dest_lon) ** 2,
                    )
                    all_coords = all_coords[: end_coord_idx + 1]

        if not stops and not all_coords:
            raise RailServiceError(
                "ROUTE_NOT_FOUND",
                f"No route geometry found for train {train_clean}.",
                status_code=404,
            )

        self._put_cache(
            static_key,
            "ROUTE",
            {
                "stops": stops,
                "fullStops": full_stops,
                "coords": [[p[0], p[1]] for p in all_coords],
            },
            self.config.route_cache_ttl_seconds,
        )
        return stops, all_coords, full_stops

    async def get_route_geometry(
        self, train_no: str, to_station: Optional[str] = None
    ) -> RouteGeometryResponse:
        train_clean = train_no.strip()
        to_clean = to_station.strip().upper() if to_station else ""

        # Static route cached for 24h; live position ALWAYS resolved dynamically
        stops, all_coords, full_stops = await self._get_static_route(train_clean, to_clean)
        live = await self.get_live_train_status(train_clean)

        # Search full_stops first so if train already passed user's destination,
        # its marker still shows the real live station instead of resetting to origin.
        current_stop = next(
            (
                st
                for st in full_stops
                if live.currentStationCode
                and str(st.get("code", "")).upper() == live.currentStationCode.upper()
            ),
            None,
        )

        current_pos: tuple[float, float]
        if live.currentLat is not None and live.currentLon is not None:
            current_pos = (float(live.currentLat), float(live.currentLon))
        elif current_stop is not None:
            current_pos = (float(current_stop["lat"]), float(current_stop["lng"]))
        elif all_coords:
            current_pos = all_coords[0]
        else:
            current_pos = (float(stops[0]["lat"]), float(stops[0]["lng"]))

        # Split polyline into completed vs upcoming at nearest point to live current_pos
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
            elif code and code.upper() == live.currentStationCode.upper():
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

        return RouteGeometryResponse(
            trainNo=train_clean,
            completedCoords=completed,
            upcomingCoords=upcoming,
            stations=stations,
            currentPosition=current_pos,
        )

    async def get_train_schedule(
        self, train_no: str, to_station: Optional[str] = None
    ) -> TrainScheduleResponse:
        train_clean = train_no.strip()
        to_clean = to_station.strip().upper() if to_station else ""
        static_key = f"STATIC_SCHEDULE:{train_clean}:{to_clean or 'FULL'}"

        cached = self.cache.get(static_key)
        if cached:
            raw_route = cached.payload.get("route") or []
            train_name = str(cached.payload.get("trainName") or f"Train {train_clean}")
        else:
            raw = await self.client.get_train_schedule(train_clean)
            data = raw.get("data") or {}
            train_info = data.get("train") or {}
            train_name = str(train_info.get("name") or f"Train {train_clean}")
            raw_route = data.get("route") or []
            if to_clean and raw_route:
                match_idx = next(
                    (
                        i
                        for i, item in enumerate(raw_route)
                        if str((item.get("station") or {}).get("code", "")).upper() == to_clean
                        or to_clean in str((item.get("station") or {}).get("name", "")).upper()
                    ),
                    None,
                )
                if match_idx is not None:
                    raw_route = raw_route[: match_idx + 1]
            self._put_cache(
                static_key,
                "ROUTE",
                {"trainName": train_name, "route": raw_route},
                self.config.route_cache_ttl_seconds,
            )

        live = await self.get_live_train_status(train_clean)
        delay_min = live.delayMinutes
        cur_code = live.currentStationCode.upper()
        next_code = live.nextStationCode.upper()

        # Fetch real per-station live route (actual times, platforms, passed/current flags)
        # cached briefly with cache_ttl_seconds so View Status shows genuine live updates.
        live_stops_by_code: dict[str, dict[str, Any]] = {}
        live_route_key = f"LIVE_RAW_ROUTE:{train_clean}"
        cached_live_route = self.cache.get(live_route_key)
        live_route_list: list[dict[str, Any]] = []
        if cached_live_route:
            live_route_list = cached_live_route.payload.get("route") or []
        else:
            try:
                raw_live = await self.client.get_live_train(train_clean)
                live_data = raw_live.get("data") or {}
                live_route_list = live_data.get("route") or []
                if live_route_list:
                    self._put_cache(
                        live_route_key,
                        "LIVE_RAW_ROUTE",
                        {"route": live_route_list},
                        self.config.cache_ttl_seconds,
                    )
            except Exception:
                live_route_list = []

        for lr_item in live_route_list:
            if not isinstance(lr_item, dict):
                continue
            code_key = str(lr_item.get("stationCode") or "").strip().upper()
            if code_key:
                live_stops_by_code[code_key] = lr_item

        def _iso_to_hhmm(raw_val: Any) -> str:
            text = str(raw_val or "").strip()
            if not text:
                return ""
            if "T" in text:
                time_part = text.split("T", 1)[1]
                return time_part[:5]
            return text[:5] if ":" in text else ""

        cur_idx = next(
            (
                i
                for i, item in enumerate(raw_route)
                if cur_code
                and str((item.get("station") or {}).get("code", "")).upper() == cur_code
            ),
            -1,
        )
        if cur_idx == -1 and next_code:
            next_idx = next(
                (
                    i
                    for i, item in enumerate(raw_route)
                    if str((item.get("station") or {}).get("code", "")).upper() == next_code
                ),
                -1,
            )
            if next_idx > 0:
                cur_idx = next_idx - 1
            elif next_idx == 0:
                cur_idx = 0

        stops: list[ScheduleStopResponse] = []
        for idx, item in enumerate(raw_route):
            st = item.get("station") or {}
            st_code = str(st.get("code", ""))
            lr = live_stops_by_code.get(st_code.upper()) or {}

            sched_arr = str(item.get("arrival") or _iso_to_hhmm(lr.get("scheduledArrival")) or "")
            sched_dep = str(item.get("departure") or _iso_to_hhmm(lr.get("scheduledDeparture")) or "")
            live_actual_arr = _iso_to_hhmm(lr.get("actualArrival"))
            live_actual_dep = _iso_to_hhmm(lr.get("actualDeparture"))
            stop_delay = lr.get("delayArrival")
            if stop_delay is None:
                stop_delay = lr.get("delayDeparture")
            effective_arr_delay = int(stop_delay) if isinstance(stop_delay, (int, float)) else delay_min
            dep_delay = lr.get("delayDeparture")
            effective_dep_delay = int(dep_delay) if isinstance(dep_delay, (int, float)) else delay_min

            lr_status = str(lr.get("status") or "").strip().lower()
            is_cur = (idx == cur_idx) or (lr_status == "at-station")
            is_passed = (
                lr_status in ("departed", "passed", "completed")
                if lr_status
                else (cur_idx >= 0 and idx < cur_idx)
            )
            if is_cur:
                is_passed = False

            stops.append(
                ScheduleStopResponse(
                    code=st_code,
                    name=str(st.get("name", "")),
                    distanceKm=float(item.get("distance") or lr.get("distance") or 0.0),
                    platform=str(lr.get("platform") or item.get("platform") or ""),
                    scheduledArrival=sched_arr,
                    actualArrival=live_actual_arr
                    or (self._shift_hhmm(sched_arr, effective_arr_delay) if sched_arr else ""),
                    scheduledDeparture=sched_dep,
                    actualDeparture=live_actual_dep
                    or (self._shift_hhmm(sched_dep, effective_dep_delay) if sched_dep else ""),
                    day=int(item.get("arrivalDay") or item.get("departureDay") or 1),
                    isCurrent=is_cur,
                    isPassed=is_passed,
                )
            )

        return TrainScheduleResponse(
            trainNo=train_clean,
            trainName=live.trainName or train_name,
            status=live.status,
            delayMinutes=delay_min,
            currentStationCode=live.currentStationCode,
            currentStationName=live.currentStationName,
            nextStationCode=live.nextStationCode,
            nextStationName=live.nextStationName,
            avgSpeedKmh=live.avgSpeedKmh,
            stops=stops,
        )

    async def get_next_trains(
        self,
        from_station: str,
        to_station: str,
        after_epoch: Optional[int] = None,
        after_hhmm: Optional[str] = None,
        filter_mode: str = "ALL",
    ) -> NextTrainsListResponse:
        from_code = await self._resolve_station_code(from_station)
        to_code = await self._resolve_station_code(to_station)

        now_ist = self._now_ist()
        if after_epoch is not None:
            if after_epoch <= 0:
                after_dt = now_ist.replace(hour=0, minute=0, second=0, microsecond=0)
            else:
                # Handle JS millisecond timestamps as well as seconds
                epoch_sec = (
                    after_epoch / 1000.0 if after_epoch > 10_000_000_000 else float(after_epoch)
                )
                candidate = datetime.fromtimestamp(epoch_sec, tz=self.tz)
                after_dt = (
                    now_ist.replace(hour=0, minute=0, second=0, microsecond=0)
                    if candidate.year < 2000
                    else candidate
                )
        elif after_hhmm:
            after_dt = self._parse_time_ist(after_hhmm)
        else:
            after_dt = now_ist

        date_str = after_dt.strftime("%Y-%m-%d")
        after_label = after_dt.strftime("%H:%M")

        cache_key = f"BETWEEN:{from_code}:{to_code}:{date_str}"
        cached = self.cache.get(cache_key)
        raw: Optional[dict[str, Any]] = cached.payload if cached else None

        if raw is None:
            try:
                raw = await self.client.get_trains_between(from_code, to_code, date=date_str)
            except UpstreamRailRadarError as exc:
                # If a caller passed an all-caps station name (e.g. "NERUL") instead of its code ("NEU"),
                # resolve via station search and retry once.
                if exc.status_code == 404:
                    resolved_from = await self._search_station_code_force(from_station)
                    resolved_to = await self._search_station_code_force(to_station)
                    if (resolved_from, resolved_to) != (from_code, to_code):
                        from_code, to_code = resolved_from, resolved_to
                        cache_key = f"BETWEEN:{from_code}:{to_code}:{date_str}"
                        raw = await self.client.get_trains_between(
                            from_code, to_code, date=date_str
                        )
                    else:
                        stale = self.cache.get(cache_key, ignore_ttl=True)
                        if stale:
                            raw = stale.payload
                        else:
                            raise exc
                else:
                    stale = self.cache.get(cache_key, ignore_ttl=True)
                    if stale:
                        raw = stale.payload
                    else:
                        raise exc
            self._put_cache(
                cache_key, "BETWEEN", raw, self.config.cache_ttl_seconds
            )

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
        self._put_cache(
            f"DEMO_OVERRIDE:TRIP:{request.tripId}",
            "DEMO_OVERRIDE",
            payload,
            self.config.demo_override_ttl_seconds,
        )
        if request.trainNo:
            self._put_cache(
                f"DEMO_OVERRIDE:TRAIN:{request.trainNo}",
                "DEMO_OVERRIDE",
                payload,
                self.config.demo_override_ttl_seconds,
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
            if cached_trip:
                req = EvaluateTripRequest(**cached_trip.payload)
            elif self.trip_lookup is not None:
                found = self.trip_lookup(trip_id)
                if found is not None:
                    req = found
            if req.leg1 is None:
                raise RailServiceError(
                    "TRIP_NOT_FOUND",
                    f"Trip '{trip_id}' details are required to evaluate connection risk.",
                    status_code=404,
                )
        else:
            self._put_cache(
                cache_key, "TRIP", req.model_dump(), self.config.trip_cache_ttl_seconds
            )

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
            buffer_min = max(0, self.config.default_single_leg_buffer_min - leg1_delay)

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
