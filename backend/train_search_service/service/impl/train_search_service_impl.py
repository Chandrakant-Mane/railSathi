"""Business logic for Train Search Microservice (Express & Mumbai Local)."""

from __future__ import annotations

from datetime import datetime
from typing import Any, Literal, Optional
from zoneinfo import ZoneInfo

from train_search_service.config.search_config import SearchConfig
from train_search_service.dto.search_dto import (
    IntermediateStopDTO,
    StationBoardItemDTO,
    StationBoardResponseDTO,
    StationSuggestionDTO,
    TrainSearchResponseDTO,
    TrainSearchResultDTO,
    TrainStopsResponseDTO,
)
from train_search_service.exception.global_exception_handler import (
    SearchServiceError,
    UpstreamProviderError,
)
from train_search_service.repository.interfaces.i_search_cache_repository import (
    ISearchCacheRepository,
)
from train_search_service.service.interfaces.i_railway_provider import IRailwayProvider
from train_search_service.service.interfaces.i_train_search_service import (
    ITrainSearchService,
)


def _is_local_train(train_obj: dict[str, Any]) -> bool:
    t_type = str(train_obj.get("type") or "").lower()
    t_name = str(train_obj.get("name") or "").lower()
    t_num = str(train_obj.get("number") or "")
    if any(k in t_type for k in ("suburban", "emu", "local", "memu", "demu")):
        return True
    if "local" in t_name or "emu" in t_name:
        return True
    return len(t_num) == 5 and t_num.startswith("9")


def _derive_speed_badge(train_obj: dict[str, Any], is_local: bool) -> str:
    t_name = str(train_obj.get("name") or "").lower()
    t_type = str(train_obj.get("type") or "").lower()
    if is_local:
        if "fast" in t_name or "semi" in t_name:
            return "F"
        if "ac" in t_name:
            return "AC"
        return "S"
    if "vande" in t_name:
        return "VB"
    if "rajdhani" in t_name or "shatabdi" in t_name:
        return "PRM"
    if "superfast" in t_type or "sf" in t_name:
        return "SF"
    return "EXP"


def _format_duration(minutes: int) -> str:
    hrs, mins = divmod(max(0, int(minutes)), 60)
    return f"{hrs}hr {mins:02d}min"


class TrainSearchServiceImpl(ITrainSearchService):
    def __init__(
        self,
        config: SearchConfig,
        provider: IRailwayProvider,
        cache: ISearchCacheRepository,
    ) -> None:
        self.config = config
        self.provider = provider
        self.cache = cache
        self.tz = ZoneInfo(config.app_timezone)

    def _today_ist(self) -> str:
        return datetime.now(self.tz).strftime("%Y-%m-%d")

    async def autocomplete_stations(
        self, query: str, category: Literal["EXPRESS", "LOCAL"] = "EXPRESS"
    ) -> list[StationSuggestionDTO]:
        cleaned = query.strip()
        if len(cleaned) < 2:
            return []

        cache_key = f"AUTOCOMPLETE:{category}:{cleaned.upper()}"
        cached = self.cache.get(cache_key)
        if cached:
            return [StationSuggestionDTO(**item) for item in cached.get("items", [])]

        raw = await self.provider.search_stations(cleaned)
        items_raw = raw.get("data") or []
        results: list[StationSuggestionDTO] = []
        for item in items_raw:
            code = str(item.get("code") or "").strip().upper()
            name = str(item.get("name") or "").strip()
            if not code or not name:
                continue
            city = item.get("city")
            is_suburban = bool(city and "mumbai" in str(city).lower())
            results.append(
                StationSuggestionDTO(
                    code=code,
                    name=name,
                    city=str(city) if city else None,
                    isSuburban=is_suburban,
                )
            )
            if len(results) >= 12:
                break

        self.cache.put(
            cache_key,
            {"items": [r.model_dump() for r in results]},
            self.config.station_cache_ttl_seconds,
        )
        return results

    async def _resolve_code(self, raw_station: str) -> str:
        cleaned = raw_station.strip()
        if not cleaned:
            raise SearchServiceError("INVALID_STATION", "Station is required.", 400)
        upper = cleaned.upper()
        if cleaned == upper and upper.isalpha() and 2 <= len(upper) <= 4 and " " not in upper:
            return upper

        cache_key = f"STATION_CODE:{upper}"
        cached = self.cache.get(cache_key)
        if cached and cached.get("code"):
            return str(cached["code"]).upper()

        raw = await self.provider.search_stations(cleaned)
        items = raw.get("data") or []
        if isinstance(items, list) and items:
            chosen = next(
                (
                    i
                    for i in items
                    if str(i.get("name", "")).strip().upper() == upper
                    or str(i.get("code", "")).strip().upper() == upper
                ),
                items[0],
            )
            code = str(chosen.get("code", "")).strip().upper()
            if code:
                self.cache.put(cache_key, {"code": code}, self.config.station_cache_ttl_seconds)
                return code

        raise SearchServiceError(
            "STATION_NOT_FOUND",
            f"Could not find railway station matching '{raw_station}'.",
            400,
        )

    async def search_trains(
        self,
        from_station: str,
        to_station: str,
        category: Literal["EXPRESS", "LOCAL"] = "EXPRESS",
        date_str: Optional[str] = None,
    ) -> TrainSearchResponseDTO:
        from_code = await self._resolve_code(from_station)
        to_code = await self._resolve_code(to_station)

        if from_code == to_code:
            raise SearchServiceError(
                "SAME_STATION",
                "Source and destination stations cannot be the same.",
                400,
            )

        target_date = date_str.strip() if date_str and date_str.strip() else self._today_ist()
        cache_key = f"BETWEEN:{from_code}:{to_code}:{target_date}"
        data_source: Literal["RAILRADAR", "CACHE"] = "RAILRADAR"

        cached = self.cache.get(cache_key)
        raw: Optional[dict[str, Any]] = cached

        if raw is None:
            try:
                raw = await self.provider.get_trains_between(from_code, to_code, target_date)
                self.cache.put(cache_key, raw, self.config.live_cache_ttl_seconds)
            except UpstreamProviderError as exc:
                stale = self.cache.get(cache_key, ignore_ttl=True)
                if stale:
                    raw = stale
                    data_source = "CACHE"
                else:
                    raise exc
        else:
            data_source = "CACHE"

        data = raw.get("data") or {}
        from_info = data.get("from") or {}
        to_info = data.get("to") or {}
        trains_raw = data.get("trains") or []

        results: list[TrainSearchResultDTO] = []
        for item in trains_raw:
            tr = item.get("train") or {}
            frm = item.get("from") or {}
            to = item.get("to") or {}
            live = item.get("live") or {}

            is_local = _is_local_train(tr)
            if category == "LOCAL" and not is_local:
                continue
            if category == "EXPRESS" and is_local:
                continue

            run_days = [str(d).upper() for d in (tr.get("runDays") or [])]
            runs_daily = len(run_days) >= 7
            today_weekday = datetime.now(self.tz).strftime("%a").upper()[:3]
            scheduled_today = runs_daily or (
                any(d[:3] == today_weekday for d in run_days) if run_days else False
            )
            live_type = str(live.get("type") or "SCHEDULED").upper()
            delay_min = int(live.get("delayMinutes") or 0)

            if live_type in ("RUNNING", "DEPARTED"):
                status_msg = f"Delayed by {delay_min}m" if delay_min > 0 else "Running on time"
            elif live_type == "NOT-RUNNING":
                # RailRadar sometimes returns "not-running" for trains that actually run today
                # (daily locals or express trains whose live GPS feed hasn't started yet).
                if scheduled_today:
                    status_msg = "Scheduled"
                    live_type = "SCHEDULED"
                else:
                    status_msg = "Not running today"
            elif live_type == "UPCOMING":
                status_msg = "Upcoming today"
            else:
                status_msg = "Scheduled"

            results.append(
                TrainSearchResultDTO(
                    trainNo=str(tr.get("number") or ""),
                    trainName=str(tr.get("name") or ""),
                    category=category,
                    trainType=str(tr.get("type") or ("Local" if is_local else "Express")),
                    speedBadge=_derive_speed_badge(tr, is_local),
                    fromCode=str(frm.get("code") or from_code),
                    fromName=str(frm.get("name") or from_info.get("name") or from_code),
                    toCode=str(to.get("code") or to_code),
                    toName=str(to.get("name") or to_info.get("name") or to_code),
                    departureTime=str(frm.get("departure") or "--:--"),
                    arrivalTime=str(to.get("arrival") or "--:--"),
                    durationLabel=_format_duration(int(item.get("duration") or 0)),
                    runningDays=run_days,
                    runsDaily=runs_daily,
                    platform=str(frm.get("platform") or ""),
                    liveStatus=live_type,
                    delayMinutes=delay_min,
                    statusMessage=status_msg,
                    dataSource=data_source,
                )
            )

        results.sort(key=lambda r: r.departureTime)
        return TrainSearchResponseDTO(
            category=category,
            fromCode=from_code,
            fromName=str(from_info.get("name") or from_code),
            toCode=to_code,
            toName=str(to_info.get("name") or to_code),
            date=target_date,
            count=len(results),
            trains=results,
        )

    async def get_station_board(
        self,
        station: str,
        category: Literal["LOCAL", "ALL"] = "LOCAL",
    ) -> StationBoardResponseDTO:
        code = await self._resolve_code(station)
        cache_key = f"STATION_BOARD:{code}"
        raw = self.cache.get(cache_key)
        if raw is None:
            raw = await self.provider.get_station_live_board(code)
            self.cache.put(cache_key, raw, self.config.live_cache_ttl_seconds)

        data = raw.get("data") or {}
        st_info = data.get("station") or {}
        window = data.get("window") or {}
        trains_raw = data.get("trains") or []

        items: list[StationBoardItemDTO] = []
        for entry in trains_raw:
            tr = entry.get("train") or {}
            is_local = _is_local_train(tr)
            if category == "LOCAL" and not is_local:
                continue

            sched = entry.get("schedule") or {}
            live = entry.get("live") or {}
            delay_min = int(live.get("delayMinutes") or sched.get("delayMinutes") or 0)
            dest_raw = tr.get("destination")
            orig_raw = tr.get("source")
            dest = (
                dest_raw.get("name")
                if isinstance(dest_raw, dict)
                else dest_raw or str(tr.get("name", "")).split("-")[-1].strip()
            )
            orig = (
                orig_raw.get("name")
                if isinstance(orig_raw, dict)
                else orig_raw or str(tr.get("name", "")).split("-")[0].strip()
            )

            items.append(
                StationBoardItemDTO(
                    trainNo=str(tr.get("number") or ""),
                    trainName=str(tr.get("name") or ""),
                    speedBadge=_derive_speed_badge(tr, is_local),
                    platform=str(sched.get("platform") or entry.get("platform") or ""),
                    scheduledTime=str(
                        sched.get("departure") or sched.get("arrival") or entry.get("time") or "--:--"
                    ),
                    destinationName=str(dest),
                    originName=str(orig),
                    delayMinutes=delay_min,
                    statusLabel=f"{delay_min}m late" if delay_min > 0 else "On time",
                )
            )

        items.sort(key=lambda x: x.scheduledTime)
        return StationBoardResponseDTO(
            stationCode=str(st_info.get("code") or code),
            stationName=str(st_info.get("name") or code),
            windowFrom=str(window.get("from") or ""),
            windowTo=str(window.get("to") or ""),
            trains=items[:30],
        )

    async def get_train_stops(self, train_no: str) -> TrainStopsResponseDTO:
        cleaned = train_no.strip()
        if not cleaned:
            raise SearchServiceError("INVALID_TRAIN", "Train number is required.", 400)

        cache_key = f"TRAIN_STOPS:{cleaned}"
        raw = self.cache.get(cache_key)
        if raw is None:
            raw = await self.provider.get_train_stops(cleaned)
            self.cache.put(cache_key, raw, self.config.schedule_cache_ttl_seconds)

        data = raw.get("data") or {}
        tr = data.get("train") or {}
        stops_raw = data.get("route") or []
        stops = [
            IntermediateStopDTO(
                sequence=int(s.get("sequence") or idx + 1),
                code=str((s.get("station") or {}).get("code") or ""),
                name=str((s.get("station") or {}).get("name") or ""),
                arrivalTime=str(s.get("arrival") or ""),
                departureTime=str(s.get("departure") or ""),
                platform=str(s.get("platform") or ""),
                distanceKm=float(s.get("distance") or 0.0),
            )
            for idx, s in enumerate(stops_raw)
        ]
        return TrainStopsResponseDTO(
            trainNo=cleaned,
            trainName=str(tr.get("name") or f"Train {cleaned}"),
            stops=stops,
        )
