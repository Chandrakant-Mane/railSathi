import json
import uuid
from dataclasses import asdict
from datetime import datetime, timedelta
from typing import Any, Dict, List, Optional
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

import boto3

from tdr_alert_service.config.app_config import AppConfig
from tdr_alert_service.dto.tdr_proof_dto import (
    MarkAlertsReadRequestDTO,
    TdrEvaluateRequestDTO,
    TdrEvaluateResponseDTO,
)
from tdr_alert_service.entity.alert_entity import AlertEntity
from tdr_alert_service.exception.global_exception_handler import (
    IST,
    TdrServiceError,
    now_ist_iso,
)
from tdr_alert_service.repository.interfaces.i_alert_repository import IAlertRepository
from tdr_alert_service.service.interfaces.i_tdr_service import ITdrService


def _get_tz(tz_name: str):
    try:
        return ZoneInfo(tz_name)
    except ZoneInfoNotFoundError:
        return IST


def _parse_ist_time(raw: str, tz_name: str) -> datetime:
    """Parse HH:MM, HH:MM:SS, or ISO-8601 string into an IST datetime."""
    tz = _get_tz(tz_name)
    cleaned = raw.strip()
    if "T" in cleaned:
        dt = datetime.fromisoformat(cleaned.replace("Z", "+00:00"))
        return dt.astimezone(tz) if dt.tzinfo else dt.replace(tzinfo=tz)

    today = datetime.now(tz).date()
    for fmt in ("%H:%M", "%H:%M:%S"):
        try:
            parsed = datetime.strptime(cleaned, fmt).time()
            return datetime.combine(today, parsed, tzinfo=tz)
        except ValueError:
            continue
    raise ValueError(f"Invalid IST time format: '{raw}'. Expected 'HH:MM' or ISO-8601.")


class TdrServiceImpl(ITdrService):
    """Core business logic for TDR missed-connection evaluation, deadline calc, and SNS alerts."""

    MISSED_REASON = "Train Late Running / Missed Connection"
    SAFE_REASON = "Connection Safe — Leg 1 arrives before Leg 2 departure"

    def __init__(
        self,
        repository: IAlertRepository,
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

    def evaluate_tdr(self, user_id: str, request: TdrEvaluateRequestDTO) -> TdrEvaluateResponseDTO:
        """Evaluate Leg 1 actual arrival vs Leg 2 departure in IST; save & publish if missed."""
        effective_user_id = request.userId or user_id
        leg1_dt = _parse_ist_time(request.leg1ArrivalIst, self._config.timezone_name)
        leg2_dt = _parse_ist_time(request.leg2DepIst, self._config.timezone_name)

        if leg1_dt <= leg2_dt:
            return TdrEvaluateResponseDTO(
                missed=False,
                deadlineIst=None,
                reason=self.SAFE_REASON,
                copyProof="",
                tripId=request.tripId,
                pnr=request.pnr,
                remainingMinutes=0,
                portalUrl=self._config.irctc_tdr_portal_url,
            )

        deadline_dt = leg1_dt + timedelta(hours=self._config.tdr_window_hours)
        deadline_ist = deadline_dt.strftime("%H:%M")
        leg1_str = leg1_dt.strftime("%H:%M")
        leg2_str = leg2_dt.strftime("%H:%M")

        delay_part = f" (+{request.delayMinutes}m late)" if request.delayMinutes else ""
        station_part = f" at {request.transferStation}" if request.transferStation else ""
        copy_proof = (
            f"TDR Proof | PNR: {request.pnr} | Train {request.trainNo}{delay_part} "
            f"arrived {leg1_str} IST{station_part} after connecting train departure {leg2_str} IST. "
            f"Reason: {self.MISSED_REASON}. File TDR before {deadline_ist} IST."
        )

        alert_id = f"alert_{uuid.uuid4().hex[:12]}"
        trip_id = request.tripId or f"trip_{request.trainNo}_{request.pnr[-4:]}"
        alert = AlertEntity(
            userId=effective_user_id,
            alertId=alert_id,
            pnr=request.pnr,
            tripId=trip_id,
            trainNo=request.trainNo,
            missed=True,
            deadlineIst=deadline_ist,
            reason=self.MISSED_REASON,
            copyProof=copy_proof,
            leg1ArrivalIst=leg1_str,
            leg2DepIst=leg2_str,
            read=False,
            headline=f"Missed Connection — File TDR before {deadline_ist} IST",
            leg1Label=f"Train {request.trainNo} Arrival",
            leg1Value=f"{leg1_str} IST{delay_part}",
            leg2Label=f"Leg 2 {request.leg2TrainNo or 'Connecting'} Dep",
            leg2Value=f"{leg2_str} IST",
            platform=request.platform or "TBD",
            tone="error",
            createdAt=now_ist_iso(),
        )
        self._repo.save_alert(alert)

        sns_payload = {
            "eventType": "TDR_MISSED",
            "userId": effective_user_id,
            "pnr": request.pnr,
            "deadlineIst": deadline_ist,
            "delayProof": copy_proof,
        }
        if self._config.sns_alerts_topic_arn:
            self._get_sns_client().publish(
                TopicArn=self._config.sns_alerts_topic_arn,
                Message=json.dumps(sns_payload),
                Subject=f"RailSaathi TDR Alert: PNR {request.pnr}",
            )

        return TdrEvaluateResponseDTO(
            missed=True,
            deadlineIst=deadline_ist,
            reason=self.MISSED_REASON,
            copyProof=copy_proof,
            alertId=alert_id,
            tripId=trip_id,
            pnr=request.pnr,
            remainingMinutes=self._config.tdr_window_hours * 60,
            portalUrl=self._config.irctc_tdr_portal_url,
        )

    def get_tdr_packet(self, user_id: str, trip_id: str) -> Dict[str, Any]:
        """Return PWA-compatible TdrPacket for a tripId."""
        alerts = [a for a in self._repo.list_alerts(user_id) if a.tripId == trip_id and a.missed]
        if not alerts:
            raise TdrServiceError("INTERNAL_ERROR", f"No missed-connection TDR found for '{trip_id}'.", 404)
        latest = alerts[-1]
        return {
            "tripId": latest.tripId,
            "pnr": latest.pnr,
            "reason": latest.reason,
            "delayProof": latest.copyProof,
            "deadlineTimeLabel": f"{latest.deadlineIst} IST",
            "remainingMinutes": self._config.tdr_window_hours * 60,
            "portalUrl": self._config.irctc_tdr_portal_url,
        }

    def list_alerts(self, user_id: str) -> List[Dict[str, Any]]:
        """List all alerts for a userId."""
        return [asdict(a) for a in self._repo.list_alerts(user_id)]

    def get_notifications_timeline(self, user_id: str) -> Dict[str, Any]:
        """Format stored alerts into the PWA NotificationTimeline shape."""
        alerts = self._repo.list_alerts(user_id)
        missed_alerts = [a for a in alerts if a.missed]
        featured = None
        if missed_alerts:
            top = missed_alerts[-1]
            featured = {
                "alertId": top.alertId,
                "badgeLabel": "TDR DEADLINE",
                "headline": top.headline or f"File TDR before {top.deadlineIst} IST",
                "leg1Label": top.leg1Label,
                "leg1Value": top.leg1Value or top.leg1ArrivalIst,
                "leg2Label": top.leg2Label,
                "leg2Value": top.leg2Value or top.leg2DepIst,
                "pnr": top.pnr,
                "platform": top.platform or "TBD",
                "tripId": top.tripId,
            }

        earlier = [
            {
                "alertId": a.alertId,
                "timeLabel": a.leg1ArrivalIst or "Just now",
                "title": a.reason or "TDR Alert",
                "description": a.copyProof,
                "tone": a.tone if a.tone in ("warning", "success", "error") else "error",
                "read": a.read,
            }
            for a in reversed(alerts)
        ]
        return {
            "updatedAgoLabel": "Updated just now",
            "unreadCount": sum(1 for a in alerts if not a.read),
            "featuredCriticalAlert": featured,
            "earlierUpdates": earlier,
        }

    def mark_alerts_read(
        self, user_id: str, request: MarkAlertsReadRequestDTO
    ) -> Dict[str, Any]:
        """Mark alerts as read and return updated unreadCount."""
        effective_user_id = request.userId or user_id
        updated = self._repo.mark_alerts_read(effective_user_id, request.alertIds)
        all_alerts = self._repo.list_alerts(effective_user_id)
        return {
            "updatedCount": len(updated),
            "unreadCount": sum(1 for a in all_alerts if not a.read),
        }
