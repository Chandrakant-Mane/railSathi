from datetime import date, datetime, timedelta
from typing import List, Tuple
from uuid import uuid4

from pass_vault_service.dto.pass_dto import PassDTO, ProfileSummaryDTO
from pass_vault_service.entity.pass_entity import PassEntity
from pass_vault_service.exception.custom_exception import (
    PassVaultErrorCode,
    PassVaultException,
)
from pass_vault_service.pojo.req.create_pass_req import CreatePassReq
from pass_vault_service.repository.interfaces.i_pass_repository import IPassRepository
from pass_vault_service.service.helper.scheduler_helper import (
    IST,
    SchedulerHelper,
    remind_days_from_option,
)
from pass_vault_service.service.interfaces.i_pass_service import IPassService


def _parse_iso_date(raw: str, field_name: str) -> date:
    try:
        return date.fromisoformat(raw.strip())
    except ValueError as exc:
        raise PassVaultException(
            PassVaultErrorCode.INVALID_PASS_DATA,
            f"Invalid {field_name} date '{raw}'; expected YYYY-MM-DD.",
        ) from exc


def _compute_expiry_status(
    valid_until: date,
    today_ist: date,
) -> Tuple[str, str]:
    days_left = (valid_until - today_ist).days
    if days_left < 0:
        return "Expired", "error"
    if days_left == 0:
        return "Expires Today", "warning"
    if days_left <= 3:
        return f"Expires in {days_left}d", "warning"
    return "Active", "success"


def _entity_to_dto(entity: PassEntity, today_ist: date) -> PassDTO:
    expiry = date.fromisoformat(entity.validUntil)
    status_label, status_tone = _compute_expiry_status(expiry, today_ist)
    return PassDTO(
        passId=entity.passId,
        title=entity.title,
        routeLabel=entity.routeLabel,
        fromStation=entity.fromStation,
        toStation=entity.toStation,
        passType=entity.passType,
        passCodeLabel=entity.passCodeLabel,
        passCodeValue=entity.passCodeValue,
        secondaryLabel=entity.secondaryLabel,
        secondaryValue=entity.secondaryValue,
        validUntil=entity.validUntil,
        statusLabel=status_label,
        statusTone=status_tone,
        footerHint=entity.footerHint,
        actionType=entity.actionType,
        qrPayload=entity.qrPayload,
        remindOption=entity.remindOption,
        autoExtracted=entity.autoExtracted,
        linkedTripId=entity.linkedTripId,
    )


class PassServiceImpl(IPassService):
    """Implements Pass Vault CRUD, validation, duplicate detection, and IST reminder sync."""

    def __init__(
        self,
        repository: IPassRepository,
        scheduler_helper: SchedulerHelper,
    ) -> None:
        self._repo = repository
        self._scheduler = scheduler_helper

    def get_profile(self, user_id: str, claims: dict | None = None) -> ProfileSummaryDTO:
        claims = claims or {}
        full_name = str(claims.get("name") or "Aarav Mehta").strip()
        parts = [p for p in full_name.split() if p]
        initials = (
            "".join(p[0].upper() for p in parts[:2]) if parts else "RS"
        )
        phone = str(claims.get("phone_number") or "+91 98••••4210")
        return ProfileSummaryDTO(
            userId=user_id,
            fullName=full_name,
            initials=initials,
            commuterSubtitle="Daily Suburban & Express Commuter",
            maskedPhone=phone,
            walletStatus="Pass Vault Active",
            irctcLinked=True,
            emergencyBuddy=claims.get("custom:emergency_buddy"),
        )

    def list_passes(self, user_id: str) -> List[PassDTO]:
        today_ist = datetime.now(IST).date()
        entities = self._repo.find_by_user(user_id)
        active_entities: List[PassEntity] = []
        for entity in entities:
            expiry = date.fromisoformat(entity.validUntil)
            # Auto-delete 2 days after expiry date
            if today_ist >= expiry + timedelta(days=2):
                self._scheduler.delete_schedules(entity.scheduleArns)
                self._repo.delete(user_id, entity.passId)
                continue
            active_entities.append(entity)
        active_entities.sort(key=lambda e: e.validUntil)
        return [_entity_to_dto(e, today_ist) for e in active_entities]

    def _validate_request(self, req: CreatePassReq) -> Tuple[date, str, str]:
        from_station = req.fromStation.strip()
        to_station = req.toStation.strip()
        if not from_station or not to_station:
            raise PassVaultException(
                PassVaultErrorCode.INVALID_PASS_DATA,
                "From Station and To Station are required.",
            )
        if from_station.upper() == to_station.upper():
            raise PassVaultException(
                PassVaultErrorCode.INVALID_PASS_DATA,
                "From Station and To Station cannot be the same.",
            )

        valid_until_date = _parse_iso_date(req.validUntil, "validUntil")
        if req.validFrom:
            valid_from_date = _parse_iso_date(req.validFrom, "validFrom")
            if valid_until_date < valid_from_date:
                raise PassVaultException(
                    PassVaultErrorCode.INVALID_PASS_DATA,
                    "Valid Until date cannot be earlier than Valid From date.",
                )

        return valid_until_date, from_station, to_station

    def _build_entity(
        self,
        user_id: str,
        pass_id: str,
        req: CreatePassReq,
        from_station: str,
        to_station: str,
        valid_until_date: date,
        existing: PassEntity | None = None,
    ) -> PassEntity:
        now_ist = datetime.now(IST)
        now_iso = now_ist.isoformat()
        status_label, status_tone = _compute_expiry_status(valid_until_date, now_ist.date())
        valid_until_str = valid_until_date.isoformat()
        ttl_dt = datetime.combine(
            valid_until_date + timedelta(days=2),
            datetime.min.time(),
            tzinfo=IST,
        )

        return PassEntity(
            userId=user_id,
            passId=pass_id,
            title=req.title or f"{from_station} ↔ {to_station}",
            routeLabel=req.routeLabel or f"{from_station} ↔ {to_station} • {req.passType}",
            fromStation=from_station,
            toStation=to_station,
            passType=req.passType.strip(),
            passCodeLabel=req.passCodeLabel or "Pass Type",
            passCodeValue=req.passCodeValue or req.passType.strip(),
            secondaryLabel=req.secondaryLabel or "Valid Until",
            secondaryValue=valid_until_str,
            validFrom=req.validFrom,
            validUntil=valid_until_str,
            statusLabel=status_label,
            statusTone=status_tone,
            footerHint=req.footerHint or "Saved in Pass Vault",
            actionType=req.actionType,
            qrPayload=req.qrPayload,
            remindOption=req.remindOption,
            autoExtracted=req.autoExtracted,
            linkedTripId=req.linkedTripId,
            pnr=req.pnr.strip() if req.pnr else None,
            remindDays=remind_days_from_option(req.remindOption),
            scheduleArns=existing.scheduleArns if existing else [],
            createdAtIst=existing.createdAtIst if existing and existing.createdAtIst else now_iso,
            updatedAtIst=now_iso,
            ttlEpoch=int(ttl_dt.timestamp()),
        )

    def create_pass(
        self,
        user_id: str,
        req: CreatePassReq,
        user_email: str | None = None,
    ) -> PassDTO:
        valid_until_date, from_station, to_station = self._validate_request(req)
        valid_until_str = valid_until_date.isoformat()

        # FR-04 / OCR-06: Duplicate PNR or identical pass check
        if req.pnr and req.pnr.strip():
            dup_pnr = self._repo.find_by_pnr(user_id, req.pnr)
            if dup_pnr:
                raise PassVaultException(
                    PassVaultErrorCode.DUPLICATE_PASS,
                    f"A pass or ticket with PNR {req.pnr.strip()} already exists.",
                    existing_pass_id=dup_pnr.passId,
                )
        else:
            dup_pass = self._repo.find_duplicate_pass(
                user_id, from_station, to_station, req.passType, valid_until_str
            )
            if dup_pass:
                raise PassVaultException(
                    PassVaultErrorCode.DUPLICATE_PASS,
                    f"A {req.passType} pass for {from_station} ↔ {to_station} expiring {valid_until_str} already exists.",
                    existing_pass_id=dup_pass.passId,
                )

        pass_id = req.passId or f"pass_{uuid4().hex[:12]}"
        entity = self._build_entity(
            user_id, pass_id, req, from_station, to_station, valid_until_date
        )
        entity.scheduleArns = self._scheduler.sync_reminders(entity, user_email=user_email)
        saved = self._repo.save(entity)
        return _entity_to_dto(saved, datetime.now(IST).date())

    def upsert_pass(
        self,
        user_id: str,
        pass_id: str,
        req: CreatePassReq,
        user_email: str | None = None,
    ) -> PassDTO:
        valid_until_date, from_station, to_station = self._validate_request(req)
        existing = self._repo.find_by_id(user_id, pass_id)
        entity = self._build_entity(
            user_id, pass_id, req, from_station, to_station, valid_until_date, existing=existing
        )
        entity.scheduleArns = self._scheduler.sync_reminders(entity, user_email=user_email)
        saved = self._repo.save(entity)
        return _entity_to_dto(saved, datetime.now(IST).date())

    def delete_pass(self, user_id: str, pass_id: str) -> None:
        existing = self._repo.find_by_id(user_id, pass_id)
        if not existing:
            return
        self._scheduler.delete_schedules(existing.scheduleArns)
        self._repo.delete(user_id, pass_id)
