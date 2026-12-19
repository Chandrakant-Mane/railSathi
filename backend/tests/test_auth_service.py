from fastapi.testclient import TestClient

from main import app


client = TestClient(app)


def test_request_otp_valid_email_and_phone():
    res = client.post(
        "/api/v1/auth/otp/request",
        json={
            "email": "commuter@example.com",
            "fullName": "Aarav Mehta",
            "phone": "9876543210",
            "emergencyContact": "9123456789",
        },
    )
    assert res.status_code == 200
    body = res.json()
    assert body["sent"] is True
    assert body["email"] == "commuter@example.com"
    assert body["channel"] == "local_email_otp"
    assert isinstance(body["devOtp"], str) and len(body["devOtp"]) == 6


def test_request_otp_invalid_email_returns_400():
    res = client.post(
        "/api/v1/auth/otp/request",
        json={
            "email": "not-an-email",
            "phone": "9876543210",
        },
    )
    assert res.status_code == 400


def test_request_otp_invalid_phone_returns_400():
    res = client.post(
        "/api/v1/auth/otp/request",
        json={
            "email": "commuter@example.com",
            "phone": "123",
        },
    )
    assert res.status_code == 400


def test_verify_otp_success_and_wrong_otp_returns_401():
    req_res = client.post(
        "/api/v1/auth/otp/request",
        json={
            "email": "verify.user@example.com",
            "fullName": "Priya Sharma",
            "phone": "9876543211",
            "emergencyContact": "9988776655",
        },
    )
    assert req_res.status_code == 200
    otp = req_res.json()["devOtp"]

    bad_res = client.post(
        "/api/v1/auth/otp/verify",
        json={
            "email": "verify.user@example.com",
            "otp": "000000" if otp != "000000" else "999999",
        },
    )
    assert bad_res.status_code == 401

    ok_res = client.post(
        "/api/v1/auth/otp/verify",
        json={
            "email": "verify.user@example.com",
            "otp": otp,
        },
    )
    assert ok_res.status_code == 200
    data = ok_res.json()
    assert data["accessToken"].startswith("local.")
    assert data["idToken"] == data["accessToken"]
    user = data["user"]
    assert user["email"] == "verify.user@example.com"
    assert user["phone"] == "+919876543211"
    assert user["emergencyContact"] == "+919988776655"
    assert user["fullName"] == "Priya Sharma"
    assert user["initials"] == "PS"
    assert user["userId"].startswith("usr_")
