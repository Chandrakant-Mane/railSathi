import json
import re
from typing import Any, Dict

from ocr_service.dto.extracted_ticket_dto import ExtractedTicketDTO

EXTRACTION_JSON_SCHEMA: Dict[str, Any] = {
    "type": "object",
    "properties": {
        "isValidTicket": {"type": "boolean"},
        "sourceType": {"type": "string"},
        "confidence": {"type": "number"},
        "trainNo": {"type": "string"},
        "trainName": {"type": "string"},
        "pnr": {"type": "string"},
        "platform": {"type": "string"},
        "fromStation": {"type": "string"},
        "departureTime": {"type": "string"},
        "toStation": {"type": "string"},
        "arrivalTime": {"type": "string"},
        "hasConnectingLeg": {"type": "boolean"},
        "leg2TrainNo": {"type": "string"},
        "leg2TrainName": {"type": "string"},
        "leg2FromStation": {"type": "string"},
        "leg2DepartureTime": {"type": "string"},
        "leg2ToStation": {"type": "string"},
        "leg2ArrivalTime": {"type": "string"},
        "leg2Platform": {"type": "string"},
        "expiryDate": {"type": ["string", "null"]},
        "passType": {
            "type": ["string", "null"],
            "enum": ["MONTHLY_UTS_SEASON", "IRCTC_ETICKET", "UTS_TICKET", None],
        },
    },
    "required": [
        "isValidTicket",
        "sourceType",
        "confidence",
        "trainNo",
        "trainName",
        "pnr",
        "fromStation",
        "departureTime",
        "toStation",
        "arrivalTime",
    ],
}


def build_extraction_prompt(document_kind: str = "TICKET") -> str:
    """Build deterministic extraction + strict mode guardrail prompt for tickets vs passes."""
    if document_kind == "PASS":
        mode_rule = (
            "1. Strict Input Guardrail (PASS MODE): Set isValidTicket=true ONLY if the image is a "
            "railway Season / Monthly / Quarterly Pass (e.g., UTS Monthly Season Ticket, MST, QST). "
            "Set isValidTicket=false if it is a single-journey ticket (IRCTC e-ticket with PNR, "
            "single UTS journey ticket, platform ticket), OR a selfie, meme, blank image, or non-railway document."
        )
    else:
        mode_rule = (
            "1. Strict Input Guardrail (TICKET MODE): Set isValidTicket=true ONLY if the image is a "
            "single-journey or reserved railway ticket (IRCTC e-ticket, UTS journey ticket, PRS counter ticket). "
            "Set isValidTicket=false if it is a Monthly/Quarterly Season Pass (MST/QST), "
            "OR a selfie, meme, blank image, or non-railway document."
        )

    return (
        f"You are an OCR & validation assistant for Indian Railways documents (mode: {document_kind}).\n"
        "Inspect the image carefully and return ONLY a valid JSON object matching the schema.\n"
        "Rules:\n"
        f"{mode_rule}\n"
        "2. Privacy Guardrail: Never include passenger names, ages, genders, phone numbers, or IDs.\n"
        "3. Extract trainNo (5-digit string if visible, else 'LOCAL' for suburban/UTS or 'N/A'), "
        "trainName, pnr (10-digit string if visible, else 'UTS-PASS' or 'N/A'), platform, "
        "fromStation, departureTime (e.g. '08:15' or ISO/IST time), toStation, arrivalTime. "
        "For dot-matrix UTS passes/tickets, cross-check any Hindi/Marathi Devanagari station line above "
        "the English line for exact spelling.\n"
        "4. If a connecting second train leg is shown, set hasConnectingLeg=true and populate leg2* fields.\n"
        "5. For monthly/quarterly season passes, extract expiryDate in YYYY-MM-DD format, passType='MONTHLY_UTS_SEASON', "
        "and set sourceType to 'Quarterly UTS Season' if the pass says QUARTERLY, else 'Monthly UTS Season'. "
        "For IRCTC e-tickets set passType='IRCTC_ETICKET'; for single UTS tickets set passType='UTS_TICKET'. "
        "If the image is NOT a railway ticket or pass at all (e.g. selfie, meme, random image), set passType=null and confidence<=0.3.\n"
        "6. Set confidence between 0.0 and 1.0 (use <=0.5 if blurry/partially unreadable)."
    )


def _strip_code_fences(raw_text: str) -> str:
    cleaned = raw_text.strip()
    match = re.search(r"```(?:json)?\s*(.*?)\s*```", cleaned, re.DOTALL)
    if match:
        return match.group(1).strip()
    return cleaned


def _non_empty(value: Any, fallback: str) -> str:
    if value is None:
        return fallback
    text = str(value).strip()
    return text if text else fallback


def parse_vision_response(raw_text: str) -> ExtractedTicketDTO:
    """Parse raw model JSON text into a normalized ExtractedTicketDTO."""
    cleaned = _strip_code_fences(raw_text)
    data = json.loads(cleaned)

    is_valid = bool(data.get("isValidTicket", False))
    confidence = float(data.get("confidence", 0.0))
    confidence = max(0.0, min(1.0, confidence))

    if not is_valid:
        return ExtractedTicketDTO(
            isValidTicket=False,
            confidence=confidence,
            autoExtracted=False,
            passType=(data.get("passType") or None) if confidence >= 0.7 else None,
        )

    return ExtractedTicketDTO(
        isValidTicket=True,
        sourceType=_non_empty(data.get("sourceType"), "IRCTC e-Ticket"),
        confidence=confidence,
        autoExtracted=True,
        trainNo=_non_empty(data.get("trainNo"), "N/A"),
        trainName=_non_empty(data.get("trainName"), "Indian Railways"),
        pnr=_non_empty(data.get("pnr"), "N/A"),
        platform=str(data.get("platform") or "").strip(),
        fromStation=_non_empty(data.get("fromStation"), "N/A"),
        departureTime=_non_empty(data.get("departureTime"), "N/A"),
        toStation=_non_empty(data.get("toStation"), "N/A"),
        arrivalTime=_non_empty(data.get("arrivalTime"), "N/A"),
        hasConnectingLeg=bool(data.get("hasConnectingLeg", False)),
        leg2TrainNo=str(data.get("leg2TrainNo") or "").strip(),
        leg2TrainName=str(data.get("leg2TrainName") or "").strip(),
        leg2FromStation=str(data.get("leg2FromStation") or "").strip(),
        leg2DepartureTime=str(data.get("leg2DepartureTime") or "").strip(),
        leg2ToStation=str(data.get("leg2ToStation") or "").strip(),
        leg2ArrivalTime=str(data.get("leg2ArrivalTime") or "").strip(),
        leg2Platform=str(data.get("leg2Platform") or "").strip(),
        expiryDate=data.get("expiryDate") or None,
        passType=data.get("passType") or None,
    )
