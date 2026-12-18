import json
import uuid
from dataclasses import asdict
from datetime import datetime
from typing import Any, Dict, List, Optional

import boto3

from journey_gps_service.config.app_config import AppConfig
from journey_gps_service.dto.gps_update_dto import (
    CreateTripRequestDTO,
    GpsUpdateRequestDTO,
    GpsUpdateResponseDTO,
    TrackingMode,
)
from journey_gps_service.entity.trip_entity import TripEntity
from journey_gps_service.exception.global_exception_handler import (
    IST,
    JourneyServiceError,
    now_ist_iso,
)
from journey_gps_service.repository.interfaces.i_trip_repository import ITripRepository
from journey_gps_service.service.helper.haversine_helper import (
    compute_eta_mins,
    estimate_dead_reckoning_distance_km,
    haversine_distance_km,
)
from journey_gps_service.service.interfaces.i_trip_service import ITripService


def _parse_datetime(raw: Optional[str], epoch: Optional[int], fallback: datetime) -> datetime:
    """Parse ISO-8601 string or epoch seconds into a timezone-aware IST datetime."""
    if raw:
        dt = datetime.fromisoformat(raw.replace("Z", "+00:00"))
        return dt if dt.tzinfo else dt.replace(tzinfo=IST)
    if epoch is not None:
        epoch_sec = epoch / 1000.0 if epoch > 1e11 else float(epoch)
        return datetime.fromtimestamp(epoch_sec, tz=IST)
    return fallback


class TripServiceImpl(ITripService):
    """Core business logic for Journey & GPS Tracking, Dead-Reckoning, and SNS Escalation."""

    def __init__(
        self,
        repository: ITripRepository,
        config: AppConfig,
        sns_client: Optional[Any] = None,
    ) -> None:
        self._repo = repository
        self._config = config
        self._sns = sns_client

    def _get_sns_client(self) -> Any:
        if self._sns is None:
            self._sns = boto3.client("sns", region_name=self._config.aws_region)
        return self._sns

    def create_trip(self, user_id: str, request: CreateTripRequestDTO) -> Dict[str, Any]:
        """Create and persist a new trip with isAwake=False."""
        effective_user_id = request.userId or user_id
        trip_id = f"trip_{uuid.uuid4().hex[:12]}"
        trip = TripEntity(
            userId=effective_user_id,
            tripId=trip_id,
            destStation=request.destStation or "",
            destLat=float(request.destLat),
            destLng=float(request.destLng),
            bufferType=request.bufferType,
            bufferValue=float(request.bufferValue),
            isAwake=False,
            emergencyContact=request.emergencyContact,
            pnr=request.pnr,
            trainNo=request.trainNo,
            needCab=request.needCab,
            dropoffAddress=request.dropoffAddress,
            createdAt=now_ist_iso(),
        )
        saved = self._repo.save_trip(trip)
        return asdict(saved)

    def get_trip(self, user_id: str, trip_id: str) -> Dict[str, Any]:
        """Fetch a single trip or raise 404."""
        trip = self._repo.get_trip(user_id, trip_id)
        if not trip:
            raise JourneyServiceError("INTERNAL_ERROR", f"Trip '{trip_id}' not found.", 404)
        return asdict(trip)

    def list_trips(self, user_id: str) -> List[Dict[str, Any]]:
        """List all trips for a user."""
        return [asdict(t) for t in self._repo.list_trips(user_id)]

    def ingest_gps(
        self,
        user_id: str,
        trip_id: str,
        request: GpsUpdateRequestDTO,
        now_dt: Optional[datetime] = None,
    ) -> GpsUpdateResponseDTO:
        """Ingest GPS telemetry, detect staleness for dead-reckoning, evaluate alarm & escalation."""
        effective_user_id = request.userId or user_id
        trip = self._repo.get_trip(effective_user_id, trip_id)
        if not trip:
            raise JourneyServiceError("INTERNAL_ERROR", f"Trip '{trip_id}' not found.", 404)

        current_dt = now_dt or datetime.now(IST)
        ping_dt = _parse_datetime(request.timestamp, request.capturedAtEpoch, current_dt)
        lng = float(request.lng)

        raw_distance_km = haversine_distance_km(request.lat, lng, trip.destLat, trip.destLng)
        mode = TrackingMode.GPS
        distance_km = raw_distance_km

        is_poor_accuracy = (
            request.accuracyMeters is not None
            and request.accuracyMeters > self._config.gps_poor_accuracy_m
        )
        elapsed_mins = 0.0
        if trip.lastGpsAt:
            last_dt = _parse_datetime(trip.lastGpsAt, None, current_dt)
            elapsed_mins = max(0.0, (ping_dt - last_dt).total_seconds() / 60.0)

        is_stale = bool(trip.lastGpsAt and elapsed_mins > self._config.gps_stale_threshold_mins)

        if is_stale or is_poor_accuracy:
            mode = TrackingMode.DEAD_RECKONING
            if is_stale and trip.lastLat is not None and trip.lastLng is not None:
                last_dist_km = haversine_distance_km(
                    trip.lastLat, trip.lastLng, trip.destLat, trip.destLng
                )
                est_speed = trip.lastSpeedKmh if trip.lastSpeedKmh is not None else request.speedKmh
                est_dist_km = estimate_dead_reckoning_distance_km(
                    last_dist_km, est_speed, elapsed_mins / 60.0
                )
                distance_km = min(raw_distance_km, est_dist_km)

        effective_speed = (
            request.speedKmh
            if request.speedKmh > 0
            else (trip.lastSpeedKmh or 0.0 if mode == TrackingMode.DEAD_RECKONING else 0.0)
        )
        eta_mins = compute_eta_mins(distance_km, effective_speed)

        trigger_alarm = self._should_trigger_alarm(trip, distance_km, eta_mins, mode)

        # Update telemetry state on entity
        trip.lastLat = request.lat
        trip.lastLng = lng
        trip.lastSpeedKmh = request.speedKmh
        trip.lastGpsAt = ping_dt.isoformat(timespec="seconds")

        if trigger_alarm and not trip.alarmTriggeredAt:
            trip.alarmTriggeredAt = current_dt.isoformat(timespec="seconds")

        escalation_triggered = self._evaluate_escalation(trip, current_dt)

        self._repo.update_trip(trip)
        return GpsUpdateResponseDTO(
            etaMins=eta_mins,
            distanceKm=distance_km,
            mode=mode,
            triggerAlarm=trigger_alarm,
            escalationTriggered=escalation_triggered,
        )

    def _should_trigger_alarm(
        self,
        trip: TripEntity,
        distance_km: float,
        eta_mins: Optional[float],
        mode: TrackingMode,
    ) -> bool:
        """Evaluate whether Wake-Up Alarm should fire based on bufferType and Dead-Reckoning."""
        if trip.isAwake:
            return False

        if trip.bufferType in ("DIST", "DIST_2KM"):
            return distance_km <= trip.bufferValue

        early_mins = (
            self._config.dead_reckoning_early_mins
            if mode == TrackingMode.DEAD_RECKONING
            else 0
        )
        threshold_mins = trip.bufferValue + early_mins
        return eta_mins is not None and eta_mins <= threshold_mins

    def _evaluate_escalation(self, trip: TripEntity, current_dt: datetime) -> bool:
        """Publish SNS WAKEUP_ESCALATION if alarm is unacknowledged past ALARM_ESCALATION_SECONDS."""
        if trip.isAwake or not trip.alarmTriggeredAt or trip.escalationSent:
            return False

        alarm_dt = _parse_datetime(trip.alarmTriggeredAt, None, current_dt)
        elapsed_secs = (current_dt - alarm_dt).total_seconds()
        if elapsed_secs <= self._config.alarm_escalation_seconds:
            return False

        payload = {
            "eventType": "WAKEUP_ESCALATION",
            "userId": trip.userId,
            "tripId": trip.tripId,
            "destStation": trip.destStation,
            "emergencyContact": trip.emergencyContact,
        }
        if self._config.sns_emergency_topic_arn:
            self._get_sns_client().publish(
                TopicArn=self._config.sns_emergency_topic_arn,
                Message=json.dumps(payload),
                Subject=f"RailSaathi Wake-Up Escalation: {trip.destStation}",
            )
        trip.escalationSent = True
        return True

    def acknowledge_awake(self, user_id: str, trip_id: str) -> Dict[str, Any]:
        """Set isAwake=True and cancel pending escalation."""
        trip = self._repo.get_trip(user_id, trip_id)
        if not trip:
            raise JourneyServiceError("INTERNAL_ERROR", f"Trip '{trip_id}' not found.", 404)

        trip.isAwake = True
        self._repo.update_trip(trip)
        return {
            "tripId": trip.tripId,
            "userId": trip.userId,
            "isAwake": True,
            "acknowledged": True,
            "escalationCancelled": True,
            "escalationSecondsLeft": 0,
        }
