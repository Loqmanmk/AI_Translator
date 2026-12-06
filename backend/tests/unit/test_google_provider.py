import json
from collections.abc import Callable
from typing import Any

import httpx
import pytest
from pydantic import SecretStr

from app.core.exceptions import ProviderUnavailableError, UnsupportedLanguageError
from app.domain.models import ProviderStatus
from app.infrastructure.providers.google import GoogleTranslateProvider

API_KEY = "test-key-123"  # a test value, not a real key
type Handler = Callable[[httpx.Request], httpx.Response]


def ok(text: str, detected: str | None = None) -> httpx.Response:
    item: dict[str, Any] = {"translatedText": text}
    if detected:
        item["detectedSourceLanguage"] = detected
    return httpx.Response(200, json={"data": {"translations": [item]}})


async def translate(handler: Handler, source: str | None = "en", target: str = "fr") -> Any:
    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
        provider = GoogleTranslateProvider(client, SecretStr(API_KEY), base_url="https://g.test")
        return await provider.translate("Hello", source, target)


async def test_translates_with_key_in_header_not_url() -> None:
    seen: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        return ok("Bonjour")

    result = await translate(handler)

    assert result.translated_text == "Bonjour"
    assert result.provider == "google"
    request = seen[0]
    assert str(request.url) == "https://g.test/language/translate/v2"
    assert request.headers["X-Goog-Api-Key"] == API_KEY
    assert API_KEY not in str(request.url)
    assert json.loads(request.content) == {
        "q": ["Hello"],
        "target": "fr",
        "format": "text",
        "source": "en",
    }


async def test_reports_googles_detected_language() -> None:
    result = await translate(lambda _: ok("Hello", detected="FR"), source=None, target="en")

    assert result.detected_source_lang == "fr"


async def test_invalid_language_raises_unsupported_language() -> None:
    def handler(_: httpx.Request) -> httpx.Response:
        return httpx.Response(400, json={"error": {"message": "Bad language pair: en|xx"}})

    with pytest.raises(UnsupportedLanguageError):
        await translate(handler)


@pytest.mark.parametrize("status", [401, 403, 429, 500])
async def test_other_errors_raise_provider_unavailable(status: int) -> None:
    with pytest.raises(ProviderUnavailableError, match=f"status {status}"):
        await translate(lambda _: httpx.Response(status, json={}))


async def test_timeout_raises_provider_unavailable() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        raise httpx.ReadTimeout("slow", request=request)

    with pytest.raises(ProviderUnavailableError, match="timed out"):
        await translate(handler)


async def test_network_error_raises_provider_unavailable() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("down", request=request)

    with pytest.raises(ProviderUnavailableError, match="ConnectError"):
        await translate(handler)


async def test_malformed_response_raises_provider_unavailable() -> None:
    with pytest.raises(ProviderUnavailableError, match="unexpected response format"):
        await translate(lambda _: httpx.Response(200, json={"data": {"translations": []}}))


def test_is_always_available() -> None:
    provider = GoogleTranslateProvider(httpx.AsyncClient(), SecretStr(API_KEY))

    assert provider.status() is ProviderStatus.AVAILABLE
    assert len(provider.supported_languages()) == 43
