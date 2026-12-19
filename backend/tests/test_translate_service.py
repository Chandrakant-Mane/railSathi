from unittest.mock import MagicMock, patch
from fastapi.testclient import TestClient

from main import app

client = TestClient(app)


def test_translate_en_passthrough():
    res = client.post(
        "/api/v1/translate",
        json={"targetLang": "en", "texts": ["RailSathi", "Save Journey"]},
    )
    assert res.status_code == 200
    assert res.json()["translations"] == ["RailSathi", "Save Journey"]


def test_translate_unsupported_language_returns_400():
    res = client.post(
        "/api/v1/translate",
        json={"targetLang": "xx", "texts": ["Hello"]},
    )
    assert res.status_code == 400


def test_translate_calls_amazon_translate_and_caches():
    mock_client = MagicMock()
    mock_client.translate_text.return_value = {"TranslatedText": "यात्रा सहेजें"}

    with patch("translate_service.controller.boto3.client", return_value=mock_client):
        res1 = client.post(
            "/api/v1/translate",
            json={"targetLang": "hi", "texts": ["Save Journey"]},
        )
        res2 = client.post(
            "/api/v1/translate",
            json={"targetLang": "hi", "texts": ["Save Journey"]},
        )

    assert res1.status_code == 200
    assert res1.json()["translations"] == ["यात्रा सहेजें"]
    assert res1.json()["provider"] == "amazon_translate"
    assert res2.json()["translations"] == ["यात्रा सहेजें"]
    assert mock_client.translate_text.call_count == 1
