import json
from pathlib import Path
from unittest.mock import MagicMock

import pytest
from botocore.exceptions import ClientError
from fastapi.testclient import TestClient

from ocr_service.app import create_app
from ocr_service.config.app_config import AppConfig, get_config
from ocr_service.controller.ocr_controller import get_ocr_service
from ocr_service.dto.extracted_ticket_dto import ExtractedTicketDTO
from ocr_service.service.impl.ocr_service_impl import OCRServiceImpl
from ocr_service.service.impl.vision_prompt_helper import parse_vision_response
from ocr_service.util.s3_presign_util import StorageUtil


@pytest.fixture()
def local_config(tmp_path: Path) -> AppConfig:
    return AppConfig(
        app_env="local",
        local_mode=True,
        local_upload_dir=str(tmp_path / "uploads"),
        local_base_url="http://testserver",
        bedrock_enabled=True,
        gemini_api_key="test-gemini-key",
    )


def _make_client(
    cfg: AppConfig,
    bedrock_mock: MagicMock,
    gemini_mock: MagicMock,
) -> TestClient:
    app = create_app()
    storage = StorageUtil(cfg)
    svc = OCRServiceImpl(
        config=cfg,
        storage_util=storage,
        bedrock_client=bedrock_mock,
        gemini_client=gemini_mock,
    )
    app.dependency_overrides[get_config] = lambda: cfg
    app.dependency_overrides[get_ocr_service] = lambda: svc
    return TestClient(app)


def test_health_endpoint(local_config: AppConfig) -> None:
    client = _make_client(local_config, MagicMock(), MagicMock())
    res = client.get("/health")
    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "ok"
    assert body["service"] == "ocr_service"
    assert body["localMode"] is True


def test_presign_rejects_unsupported_mime_and_oversized(local_config: AppConfig) -> None:
    client = _make_client(local_config, MagicMock(), MagicMock())

    bad_mime = client.post(
        "/api/v1/documents/presigned-urls",
        json={"fileName": "malware.exe", "mimeType": "application/x-msdownload", "sizeBytes": 1024},
    )
    assert bad_mime.status_code == 400
    assert bad_mime.json()["errorCode"] == "UNSUPPORTED_MIME"

    too_big = client.post(
        "/api/v1/documents/presigned-urls",
        json={"fileName": "huge.jpg", "mimeType": "image/jpeg", "sizeBytes": 10 * 1024 * 1024},
    )
    assert too_big.status_code == 400
    assert too_big.json()["errorCode"] == "FILE_TOO_LARGE"


def test_full_local_ticket_scan_bedrock_primary(local_config: AppConfig) -> None:
    bedrock = MagicMock()
    bedrock.extract_ticket_data.return_value = ExtractedTicketDTO(
        isValidTicket=True,
        sourceType="IRCTC e-Ticket",
        confidence=0.96,
        autoExtracted=True,
        trainNo="12952",
        trainName="Mumbai Rajdhani",
        pnr="4829104821",
        platform="4",
        fromStation="CSMT",
        departureTime="16:35",
        toStation="PUNE",
        arrivalTime="19:50",
    )
    gemini = MagicMock()
    client = _make_client(local_config, bedrock, gemini)

    presign = client.post(
        "/api/v1/documents/presigned-urls",
        json={"fileName": "ticket.jpg", "mimeType": "image/jpeg", "sizeBytes": 128},
    )
    assert presign.status_code == 200
    p_data = presign.json()
    assert p_data["s3Key"].startswith("uploads/local-user/")

    put_res = client.put(
        f"/api/v1/documents/local-upload/{p_data['s3Key']}",
        content=b"\xff\xd8\xff\xe0fake-jpeg-bytes",
        headers={"Content-Type": "image/jpeg"},
    )
    assert put_res.status_code == 200

    scan = client.post(
        "/api/v1/documents/tickets/scan",
        json={"documentId": p_data["documentId"], "s3Key": p_data["s3Key"]},
    )
    assert scan.status_code == 200
    s_data = scan.json()
    assert s_data["documentId"] == p_data["documentId"]
    assert s_data["trainNo"] == "12952"
    assert s_data["pnr"] == "4829104821"
    assert s_data["fromStation"] == "CSMT"
    assert s_data["toStation"] == "PUNE"
    bedrock.extract_ticket_data.assert_called_once()
    gemini.extract_ticket_data.assert_not_called()


def test_bedrock_throttling_fails_over_to_gemini(local_config: AppConfig) -> None:
    bedrock = MagicMock()
    bedrock.extract_ticket_data.side_effect = ClientError(
        {"Error": {"Code": "ThrottlingException", "Message": "Rate exceeded"}},
        "Converse",
    )
    gemini = MagicMock()
    gemini.extract_ticket_data.return_value = ExtractedTicketDTO(
        isValidTicket=True,
        sourceType="Monthly UTS Season Pass",
        confidence=0.91,
        autoExtracted=True,
        trainNo="LOCAL",
        trainName="Central Line Suburban",
        pnr="UTS-PASS",
        fromStation="THANE",
        departureTime="08:00",
        toStation="CSMT",
        arrivalTime="08:45",
        expiryDate="2026-12-31",
        passType="MONTHLY_UTS_SEASON",
    )
    client = _make_client(local_config, bedrock, gemini)

    presign = client.post(
        "/api/v1/documents/presigned-urls",
        json={"fileName": "pass.png", "mimeType": "image/png", "sizeBytes": 128},
    ).json()
    client.put(
        f"/api/v1/documents/local-upload/{presign['s3Key']}",
        content=b"\x89PNGfake-png-bytes",
        headers={"Content-Type": "image/png"},
    )

    scan = client.post(
        "/api/v1/documents/passes/scan",
        json={"documentId": presign["documentId"], "s3Key": presign["s3Key"]},
    )
    assert scan.status_code == 200
    body = scan.json()
    assert body["passType"] == "MONTHLY_UTS_SEASON"
    assert body["expiryDate"] == "2026-12-31"
    bedrock.extract_ticket_data.assert_called_once()
    gemini.extract_ticket_data.assert_called_once()


def test_non_ticket_image_returns_422(local_config: AppConfig) -> None:
    bedrock = MagicMock()
    bedrock.extract_ticket_data.return_value = ExtractedTicketDTO(
        isValidTicket=False,
        confidence=0.1,
        autoExtracted=False,
    )
    client = _make_client(local_config, bedrock, MagicMock())

    presign = client.post(
        "/api/v1/documents/presigned-urls",
        json={"fileName": "selfie.jpg", "mimeType": "image/jpeg", "sizeBytes": 64},
    ).json()
    client.put(
        f"/api/v1/documents/local-upload/{presign['s3Key']}",
        content=b"selfie-bytes",
        headers={"Content-Type": "image/jpeg"},
    )

    scan = client.post(
        "/api/v1/documents/tickets/scan",
        json={"documentId": presign["documentId"], "s3Key": presign["s3Key"]},
    )
    assert scan.status_code == 422
    assert scan.json()["errorCode"] == "NOT_A_TICKET"


def test_cross_user_s3_key_rejected_with_401(local_config: AppConfig) -> None:
    client = _make_client(local_config, MagicMock(), MagicMock())
    res = client.post(
        "/api/v1/documents/tickets/scan",
        json={"documentId": "doc_123", "s3Key": "uploads/other-user/secret.jpg"},
    )
    assert res.status_code == 401
    assert res.json()["errorCode"] == "UNAUTHORIZED"


def test_parse_vision_response_handles_code_fences() -> None:
    raw = "```json\n" + json.dumps({
        "isValidTicket": True,
        "sourceType": "IRCTC e-Ticket",
        "confidence": 0.88,
        "trainNo": "11007",
        "trainName": "Deccan Express",
        "pnr": "1234567890",
        "fromStation": "CSMT",
        "departureTime": "07:00",
        "toStation": "PUNE",
        "arrivalTime": "11:05",
    }) + "\n```"
    dto = parse_vision_response(raw)
    assert dto.isValidTicket is True
    assert dto.trainNo == "11007"
    assert dto.pnr == "1234567890"


def test_unclear_fields_left_blank_not_forced() -> None:
    raw = json.dumps({
        "isValidTicket": True,
        "sourceType": "IRCTC e-Ticket",
        "confidence": 0.45,
        "trainNo": "N/A",
        "trainName": "",
        "pnr": None,
        "fromStation": "CSMT",
        "departureTime": "N/A",
        "toStation": "",
        "arrivalTime": "",
    })
    dto = parse_vision_response(raw)
    assert dto.isValidTicket is True
    assert dto.trainNo == ""
    assert dto.trainName == ""
    assert dto.pnr == ""
    assert dto.fromStation == "CSMT"
    assert dto.departureTime == ""


def test_pdf_ticket_upload_and_scan(tmp_path: Path) -> None:
    cfg = AppConfig(
        app_env="local",
        local_mode=True,
        local_upload_dir=str(tmp_path / "uploads"),
        local_base_url="http://testserver",
        allowed_mime_types=("image/jpeg", "image/png", "image/webp", "application/pdf"),
        bedrock_enabled=True,
        gemini_api_key="test-gemini-key",
    )
    bedrock = MagicMock()
    bedrock.extract_ticket_data.return_value = ExtractedTicketDTO(
        isValidTicket=True,
        sourceType="IRCTC e-Ticket",
        confidence=0.95,
        autoExtracted=True,
        trainNo="12952",
        trainName="Mumbai Rajdhani",
        pnr="4829104821",
        fromStation="CSMT",
        departureTime="16:35",
        toStation="PUNE",
        arrivalTime="19:50",
    )
    client = _make_client(cfg, bedrock, MagicMock())

    presign = client.post(
        "/api/v1/documents/presigned-urls",
        json={"fileName": "irctc_ticket.pdf", "mimeType": "application/pdf", "sizeBytes": 2048},
    )
    assert presign.status_code == 200
    p_data = presign.json()
    assert p_data["s3Key"].endswith(".pdf")

    put_res = client.put(
        f"/api/v1/documents/local-upload/{p_data['s3Key']}",
        content=b"%PDF-1.4 fake pdf bytes",
        headers={"Content-Type": "application/pdf"},
    )
    assert put_res.status_code == 200

    scan = client.post(
        "/api/v1/documents/tickets/scan",
        json={"documentId": p_data["documentId"], "s3Key": p_data["s3Key"]},
    )
    assert scan.status_code == 200
    assert scan.json()["trainNo"] == "12952"
    bedrock.extract_ticket_data.assert_called_once()
    assert bedrock.extract_ticket_data.call_args.kwargs["mime_type"] == "application/pdf"


def test_ticket_rejected_on_pass_endpoint_and_pass_rejected_on_ticket_endpoint(
    local_config: AppConfig,
) -> None:
    bedrock = MagicMock()
    bedrock.extract_ticket_data.return_value = ExtractedTicketDTO(
        isValidTicket=True,
        sourceType="IRCTC e-Ticket",
        confidence=0.95,
        autoExtracted=True,
        trainNo="22223",
        trainName="SNSI VANDEBHARAT",
        pnr="8253029419",
        fromStation="THANE",
        departureTime="06:51",
        toStation="NASHIK ROAD",
        arrivalTime="08:57",
        passType="IRCTC_ETICKET",
    )
    client = _make_client(local_config, bedrock, MagicMock())

    presign = client.post(
        "/api/v1/documents/presigned-urls",
        json={"fileName": "ticket.pdf", "mimeType": "application/pdf", "sizeBytes": 128},
    ).json()
    client.put(
        f"/api/v1/documents/local-upload/{presign['s3Key']}",
        content=b"%PDF-1.4 ticket",
        headers={"Content-Type": "application/pdf"},
    )

    pass_scan = client.post(
        "/api/v1/documents/passes/scan",
        json={"documentId": presign["documentId"], "s3Key": presign["s3Key"]},
    )
    assert pass_scan.status_code == 422
    assert pass_scan.json()["errorCode"] == "NOT_A_TICKET"
    assert "not a season pass" in pass_scan.json()["message"]

    bedrock.extract_ticket_data.return_value = ExtractedTicketDTO(
        isValidTicket=True,
        sourceType="Monthly UTS Season Pass",
        confidence=0.92,
        autoExtracted=True,
        trainNo="LOCAL",
        trainName="Central Line",
        pnr="UTS-PASS",
        fromStation="KANJUR MARG",
        departureTime="08:00",
        toStation="KURLA JN.",
        arrivalTime="08:20",
        expiryDate="2026-12-21",
        passType="MONTHLY_UTS_SEASON",
    )
    ticket_scan = client.post(
        "/api/v1/documents/tickets/scan",
        json={"documentId": presign["documentId"], "s3Key": presign["s3Key"]},
    )
    assert ticket_scan.status_code == 422
    assert ticket_scan.json()["errorCode"] == "NOT_A_TICKET"
    assert "not a train ticket" in ticket_scan.json()["message"]


