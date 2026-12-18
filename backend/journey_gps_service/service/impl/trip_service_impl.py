import re
from datetime import date, datetime, timedelta
from typing import List, Optional
from uuid import uuid4
from zoneinfo import ZoneInfo

from journey_gps_service.dto.gps_update_dto import CreateTripReq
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


def _entity_to_dto(entity: TripEntity) -> JourneyDTO:
    return JourneyDTO(**entity.model_dump(exclude={"userId", "journeyEndDate", "ttlEpoch", "createdAtIst"}))


class TripServiceImpl(ITripService):
    """Implements Trip Save, List, Get, Delete, and 2nd-day post-journey auto-cleanup."""

    def __init__(self, repository: ITripRepository) -> None:
        self._repo = repository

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
