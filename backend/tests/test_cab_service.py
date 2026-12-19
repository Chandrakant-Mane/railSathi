from fastapi.testclient import TestClient

from main import app

client = TestClient(app)


def test_cab_prefill_builds_uber_ola_rapido_deeplinks():
    res = client.post(
        "/api/v1/cabs/prefills",
        json={
            "tripId": "active",
            "dropoffAddress": "Bhilawadi",
            "exitGate": "Platform 1 Exit",
        },
        headers={"X-User-Id": "cab-test-user"},
    )
    assert res.status_code == 200
    body = res.json()
    assert body["dropoffAddress"] == "Bhilawadi"
    assert body["exitGate"] == "Platform 1 Exit"
    providers = {p["id"]: p for p in body["providers"]}
    assert set(providers.keys()) == {"uber", "ola", "rapido"}
    assert "Bhilawadi" in providers["uber"]["deepLink"]
    assert "Bhilawadi" in providers["ola"]["deepLink"]
    assert "Bhilawadi" in providers["rapido"]["deepLink"]
