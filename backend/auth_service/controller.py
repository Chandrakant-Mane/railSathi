import hashlib
import logging
import os
import re
import secrets
import time
from typing import Dict, Optional

import boto3
from botocore.exceptions import BotoCoreError, ClientError
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

logger = logging.getLogger("auth_service")

router = APIRouter(prefix="/api/v1/auth", tags=["Authentication"])

# In-memory Email OTP store for local testing (email -> {otp, expiresAt, fullName, phone, emergencyContact})
_LOCAL_OTP_STORE: Dict[str, dict] = {}
_OTP_TTL_SECONDS = 300


class RequestOtpReq(BaseModel):
    email: str = Field(..., min_length=5, max_length=120)
    fullName: Optional[str] = None
    phone: Optional[str] = None
    emergencyContact: Optional[str] = None


class RequestOtpRes(BaseModel):
    sent: bool = True
    email: str
    channel: str
    session: Optional[str] = None
    devOtp: Optional[str] = None


class VerifyOtpReq(BaseModel):
    email: str = Field(..., min_length=5, max_length=120)
    otp: str = Field(..., min_length=4, max_length=8)
    session: Optional[str] = None
    fullName: Optional[str] = None
    phone: Optional[str] = None
    emergencyContact: Optional[str] = None


class AuthUserDTO(BaseModel):
    userId: str
    email: str
    phone: str
    fullName: str
    initials: str
    emergencyContact: Optional[str] = None


class VerifyOtpRes(BaseModel):
    accessToken: str
    idToken: str
    user: AuthUserDTO


def _normalize_email(raw: str) -> str:
    email = raw.strip().lower()
    if not re.match(r"^[^@\s]+@[^@\s]+\.[^@\s]+$", email):
        raise HTTPException(status_code=400, detail="Enter a valid email address.")
    return email


def _normalize_phone(raw: Optional[str]) -> str:
    if not raw or not raw.strip():
        return ""
    digits = re.sub(r"\D", "", raw.strip())
    if len(digits) == 10:
        return f"+91{digits}"
    if len(digits) == 12 and digits.startswith("91"):
        return f"+{digits}"
    if raw.strip().startswith("+") and 10 <= len(digits) <= 15:
        return f"+{digits}"
    raise HTTPException(status_code=400, detail="Enter a valid 10-digit mobile number.")


def _initials(name: str) -> str:
    parts = [p for p in name.strip().split() if p]
    return "".join(p[0].upper() for p in parts[:2]) or "RS"


def _cognito_enabled() -> bool:
    return bool(
        os.getenv("COGNITO_USER_POOL_ID", "").strip()
        and os.getenv("COGNITO_CLIENT_ID", "").strip()
        and os.getenv("LOCAL_MODE", "true").lower() not in ("1", "true", "yes")
    )


@router.post("/otp/request", response_model=RequestOtpRes)
def request_otp(body: RequestOtpReq) -> RequestOtpRes:
    email = _normalize_email(body.email)
    phone = _normalize_phone(body.phone)
    emergency = _normalize_phone(body.emergencyContact) if body.emergencyContact else None
    full_name = (body.fullName or "RailSathi Commuter").strip()

    if _cognito_enabled():
        user_pool_id = os.getenv("COGNITO_USER_POOL_ID", "").strip()
        client_id = os.getenv("COGNITO_CLIENT_ID", "").strip()
        region = os.getenv("AWS_REGION", "ap-south-1")
        cognito = boto3.client("cognito-idp", region_name=region)
        attrs = [
            {"Name": "email", "Value": email},
            {"Name": "name", "Value": full_name},
        ]
        if phone:
            attrs.append({"Name": "phone_number", "Value": phone})

        try:
            try:
                cognito.sign_up(
                    ClientId=client_id,
                    Username=email,
                    Password=secrets.token_urlsafe(24) + "Aa1!",
                    UserAttributes=attrs,
                )
            except ClientError as exc:
                if exc.response.get("Error", {}).get("Code") != "UsernameExistsException":
                    raise

            # Ensure new/unconfirmed user is confirmed with verified email so EMAIL_OTP works on first login
            try:
                cognito.admin_confirm_sign_up(UserPoolId=user_pool_id, Username=email)
            except ClientError as exc:
                if exc.response.get("Error", {}).get("Code") != "NotAuthorizedException":
                    logger.debug("admin_confirm_sign_up note: %s", exc)
            try:
                cognito.admin_update_user_attributes(
                    UserPoolId=user_pool_id,
                    Username=email,
                    UserAttributes=[{"Name": "email_verified", "Value": "true"}],
                )
            except ClientError as exc:
                logger.debug("admin_update_user_attributes note: %s", exc)

            auth_resp = cognito.initiate_auth(
                ClientId=client_id,
                AuthFlow="USER_AUTH",
                AuthParameters={"USERNAME": email, "PREFERRED_CHALLENGE": "EMAIL_OTP"},
            )
            return RequestOtpRes(
                sent=True,
                email=email,
                channel="cognito_email_otp",
                session=auth_resp.get("Session"),
            )
        except (ClientError, BotoCoreError) as exc:
            logger.error("Cognito Email OTP request failed: %s", exc)
            raise HTTPException(status_code=502, detail="Unable to send Email OTP via Cognito.") from exc

    # Local dev mode ($0.00): generate 6-digit Email OTP
    otp = f"{secrets.randbelow(900000) + 100000}"
    _LOCAL_OTP_STORE[email] = {
        "otp": otp,
        "expiresAt": time.time() + _OTP_TTL_SECONDS,
        "fullName": full_name,
        "phone": phone,
        "emergencyContact": emergency,
    }
    logger.info("[LOCAL AUTH] Email OTP for %s (phone=%s) is %s", email, phone or "-", otp)
    return RequestOtpRes(
        sent=True,
        email=email,
        channel="local_email_otp",
        devOtp=otp if os.getenv("APP_ENV", "local") == "local" else None,
    )


@router.post("/otp/verify", response_model=VerifyOtpRes)
def verify_otp(body: VerifyOtpReq) -> VerifyOtpRes:
    email = _normalize_email(body.email)
    otp = body.otp.strip()
    phone_override = _normalize_phone(body.phone) if body.phone else ""

    if _cognito_enabled():
        client_id = os.getenv("COGNITO_CLIENT_ID", "").strip()
        region = os.getenv("AWS_REGION", "ap-south-1")
        cognito = boto3.client("cognito-idp", region_name=region)
        try:
            resp = cognito.respond_to_auth_challenge(
                ClientId=client_id,
                ChallengeName="EMAIL_OTP",
                Session=body.session or "",
                ChallengeResponses={"USERNAME": email, "EMAIL_OTP_CODE": otp},
            )
            tokens = resp.get("AuthenticationResult", {})
            access_token = tokens.get("AccessToken", "")
            id_token = tokens.get("IdToken", "")
            if not access_token:
                raise HTTPException(status_code=401, detail="Invalid or expired OTP.")
            user_id = "usr_" + hashlib.sha256(email.encode()).hexdigest()[:12]
            name = (body.fullName or "RailSathi Commuter").strip()
            return VerifyOtpRes(
                accessToken=access_token,
                idToken=id_token,
                user=AuthUserDTO(
                    userId=user_id,
                    email=email,
                    phone=phone_override,
                    fullName=name,
                    initials=_initials(name),
                    emergencyContact=body.emergencyContact,
                ),
            )
        except ClientError as exc:
            raise HTTPException(status_code=401, detail="Invalid or expired OTP.") from exc

    record = _LOCAL_OTP_STORE.get(email)
    if not record or record["expiresAt"] < time.time() or record["otp"] != otp:
        raise HTTPException(status_code=401, detail="Invalid or expired OTP.")

    _LOCAL_OTP_STORE.pop(email, None)
    full_name = (body.fullName or record.get("fullName") or "RailSathi Commuter").strip()
    phone = phone_override or record.get("phone") or ""
    emergency = body.emergencyContact or record.get("emergencyContact")
    user_id = "usr_" + hashlib.sha256(email.encode()).hexdigest()[:12]
    token = f"local.{user_id}.{secrets.token_hex(12)}"

    return VerifyOtpRes(
        accessToken=token,
        idToken=token,
        user=AuthUserDTO(
            userId=user_id,
            email=email,
            phone=phone,
            fullName=full_name,
            initials=_initials(full_name),
            emergencyContact=emergency,
        ),
    )

