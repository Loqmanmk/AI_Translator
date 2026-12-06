import json
from typing import Any

import pytest
from fastapi import FastAPI
from httpx import ASGITransport, AsyncClient

from app.core.config import Settings
from app.core.exceptions import ProviderUnavailableError
from app.main import create_app
from app.services.translation_service import TranslationService
from tests.conftest import use_service
from tests.fakes import FakeDetector, FakeProvider

URL = "/api/v1/translate"


def body(**overrides: Any) -> dict[str, Any]:
    return {"text": "Hello world", "source_lang": "en", "target_lang": "fr", **overrides}


def assert_error(response: Any, status: int, code: str) -> None:
    assert response.status_code == status
    payload = response.json()
    assert payload["error"]["code"] == code
    assert payload["error"]["message"]


# ---------------------------------------------------------------- happy paths


async def test_translates_text(client: AsyncClient, primary: FakeProvider) -> None:
    response = await client.post(URL, json=body())

    assert response.status_code == 200
    assert response.json() == {
        "translated_text": "[primary:fr] Hello world",
        "detected_source_lang": None,
        "provider": "primary",
        "latency_ms": 1,
    }
    assert primary.calls == [("Hello world", "en", "fr")]


async def test_auto_detects_when_source_is_null(client: AsyncClient) -> None:
    response = await client.post(URL, json=body(source_lang=None))

    assert response.status_code == 200
    assert response.json()["detected_source_lang"] == "en"


async def test_auto_detects_when_source_is_omitted(client: AsyncClient) -> None:
    response = await client.post(URL, json={"text": "Hello", "target_lang": "de"})

    assert response.status_code == 200
    assert response.json()["detected_source_lang"] == "en"


async def test_language_codes_are_normalised(client: AsyncClient, primary: FakeProvider) -> None:
    response = await client.post(URL, json=body(target_lang="ZH-cn"))

    assert response.status_code == 200
    assert primary.calls[0][2] == "zh-CN"


async def test_preferred_provider_is_used(client: AsyncClient) -> None:
    response = await client.post(URL, json=body(provider="backup"))

    assert response.json()["provider"] == "backup"


async def test_falls_back_when_the_preferred_provider_is_down(
    app: FastAPI, client: AsyncClient
) -> None:
    down = FakeProvider("primary", error=ProviderUnavailableError("primary", "timeout"))
    use_service(app, TranslationService([down, FakeProvider("backup")], FakeDetector("en")))

    response = await client.post(URL, json=body())

    assert response.status_code == 200
    assert response.json()["provider"] == "backup"


# ---------------------------------------------------------------- domain errors


async def test_all_providers_down_returns_503(app: FastAPI, client: AsyncClient) -> None:
    down = FakeProvider("primary", error=ProviderUnavailableError("primary", "quota"))
    use_service(app, TranslationService([down], FakeDetector("en")))

    response = await client.post(URL, json=body())

    assert_error(response, 503, "provider_unavailable")


async def test_unsupported_language_returns_422(client: AsyncClient) -> None:
    assert_error(await client.post(URL, json=body(target_lang="xx")), 422, "unsupported_language")


async def test_undetectable_language_returns_422(app: FastAPI, client: AsyncClient) -> None:
    use_service(app, TranslationService([FakeProvider()], FakeDetector(None)))

    response = await client.post(URL, json=body(source_lang=None))

    assert_error(response, 422, "language_not_detected")


async def test_unknown_provider_returns_422(client: AsyncClient) -> None:
    assert_error(await client.post(URL, json=body(provider="nope")), 422, "provider_not_found")


async def test_domain_length_limit_maps_to_text_too_long(app: FastAPI, client: AsyncClient) -> None:
    use_service(app, TranslationService([FakeProvider()], FakeDetector("en"), max_text_length=5))

    assert_error(await client.post(URL, json=body()), 422, "text_too_long")


# ---------------------------------------------------------------- request validation


async def test_text_over_5000_characters_returns_text_too_long(client: AsyncClient) -> None:
    assert_error(await client.post(URL, json=body(text="a" * 5001)), 422, "text_too_long")


async def test_text_of_exactly_5000_characters_is_accepted(client: AsyncClient) -> None:
    assert (await client.post(URL, json=body(text="a" * 5000))).status_code == 200


@pytest.mark.parametrize(
    "payload",
    [
        body(text=""),
        body(text="   \n "),
        body(target_lang="english"),
        body(source_lang="e1"),
        body(provider="Not A Name"),
        body(unexpected="field"),
        {"text": "Hello"},
        {"target_lang": "fr"},
    ],
)
async def test_invalid_payloads_return_validation_error(
    client: AsyncClient, payload: dict[str, Any]
) -> None:
    assert_error(await client.post(URL, json=payload), 422, "validation_error")


async def test_malformed_json_returns_validation_error(client: AsyncClient) -> None:
    response = await client.post(
        URL, content=b"{not json", headers={"Content-Type": "application/json"}
    )

    assert_error(response, 422, "validation_error")


# ---------------------------------------------------------------- privacy


async def test_users_text_never_appears_in_errors_or_logs(
    settings: Settings, capsys: pytest.CaptureFixture[str]
) -> None:
    private_text = "my private medical question"
    app = create_app(settings)  # built here so its log handler writes to captured stdout
    use_service(app, TranslationService([FakeProvider()], FakeDetector(None)))
    transport = ASGITransport(app=app)
    async with (
        app.router.lifespan_context(app),
        AsyncClient(transport=transport, base_url="http://t") as client,
    ):
        responses = [
            await client.post(URL, json=body(text=private_text, source_lang=None)),
            await client.post(URL, json=body(text=private_text, target_lang="english")),
            await client.post(URL, json=body(text=private_text * 300)),
        ]

    assert [r.status_code for r in responses] == [422, 422, 422]
    assert all(private_text not in r.text for r in responses)
    logs = capsys.readouterr().out
    assert logs  # something was logged...
    assert "medical" not in logs  # ...but never the text
    assert all(json.loads(line) for line in logs.splitlines() if line)


async def test_openapi_documents_translate_errors(client: AsyncClient) -> None:
    spec = (await client.get("/openapi.json")).json()
    responses = spec["paths"]["/api/v1/translate"]["post"]["responses"]

    assert {"200", "422", "429", "503"} <= responses.keys()
