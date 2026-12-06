import json
from collections.abc import Callable
from typing import Any

import httpx
import pytest

from app.core.exceptions import ProviderUnavailableError, UnsupportedLanguageError
from app.domain.languages import SUPPORTED_LANGUAGES
from app.infrastructure.providers.mymemory import MAX_QUERY_BYTES, MyMemoryProvider

type Handler = Callable[[httpx.Request], httpx.Response]


def ok(translated: str, detected: str | None = None) -> httpx.Response:
    data: dict[str, Any] = {"translatedText": translated, "match": 1}
    if detected:
        data["detectedLanguage"] = detected
    body = {
        "responseData": data,
        "quotaFinished": False,
        "responseDetails": "",
        "responseStatus": 200,
        "matches": [],
    }
    return httpx.Response(200, json=body)


def body_error(message: str, status: str = "403", quota: bool | None = None) -> httpx.Response:
    body = {
        "responseData": {"translatedText": message},
        "quotaFinished": quota,
        "responseDetails": message,
        "responseStatus": status,
        "matches": "",
    }
    return httpx.Response(200, json=body)


async def translate(
    handler: Handler,
    text: str = "Hello",
    source: str | None = "en",
    target: str = "fr",
    **options: Any,
) -> Any:
    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
        provider = MyMemoryProvider(client, base_url="https://mymemory.test", **options)
        return await provider.translate(text, source, target)


# ---------------------------------------------------------------- success


async def test_translates_and_sends_expected_query() -> None:
    seen: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        return ok("Bonjour")

    result = await translate(handler)

    assert result.translated_text == "Bonjour"
    assert result.provider == "mymemory"
    assert result.detected_source_lang is None
    assert result.latency_ms >= 0
    assert str(seen[0].url.copy_with(params=None)) == "https://mymemory.test/get"
    assert seen[0].url.params["q"] == "Hello"
    assert seen[0].url.params["langpair"] == "en|fr"
    assert "de" not in seen[0].url.params


async def test_contact_email_is_sent_to_raise_the_quota() -> None:
    seen: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        return ok("Bonjour")

    await translate(handler, email="team@example.com")

    assert seen[0].url.params["de"] == "team@example.com"


async def test_html_entities_are_decoded() -> None:
    result = await translate(lambda _: ok("C&#39;est &quot;bien&quot; &amp; beau"))

    assert result.translated_text == 'C\'est "bien" & beau'


async def test_long_text_is_sent_in_chunks_and_reassembled_in_order() -> None:
    sentences = [f"Sentence {i} talks about something rather interesting." for i in range(40)]
    text = " ".join(sentences[:20]) + "\n\n" + " ".join(sentences[20:])
    queries: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        query = request.url.params["q"]
        queries.append(query)
        return ok(query.upper())

    result = await translate(handler, text=text)

    assert len(queries) > 2
    assert all(len(q.encode("utf-8")) <= MAX_QUERY_BYTES for q in queries)
    assert result.translated_text == text.upper()


async def test_auto_detect_uses_mymemory_detection() -> None:
    seen: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        return ok("Hello everyone", detected="FR")

    result = await translate(handler, text="Bonjour tout le monde", source=None, target="en")

    assert seen[0].url.params["langpair"] == "autodetect|en"
    assert result.detected_source_lang == "fr"


async def test_detected_language_outside_catalogue_is_not_reported() -> None:
    result = await translate(lambda _: ok("Hi", detected="xx"), source=None, target="en")

    assert result.detected_source_lang is None


def test_declares_name_and_catalogue_languages() -> None:
    provider = MyMemoryProvider(httpx.AsyncClient())

    assert provider.name == "mymemory"
    assert provider.supported_languages() == SUPPORTED_LANGUAGES


# ---------------------------------------------------------------- errors reported inside HTTP 200


async def test_invalid_language_in_body_raises_unsupported_language() -> None:
    message = "'XX' IS AN INVALID TARGET LANGUAGE . EXAMPLE: LANGPAIR=EN|IT"

    with pytest.raises(UnsupportedLanguageError):
        await translate(lambda _: body_error(message))


async def test_exhausted_quota_raises_provider_unavailable() -> None:
    message = "MYMEMORY WARNING: YOU USED ALL AVAILABLE FREE TRANSLATIONS FOR TODAY"

    with pytest.raises(ProviderUnavailableError, match="quota"):
        await translate(lambda _: body_error(message, status="429", quota=True))


async def test_other_body_errors_raise_provider_unavailable() -> None:
    with pytest.raises(ProviderUnavailableError, match="status 403"):
        await translate(lambda _: body_error("QUERY LENGTH LIMIT EXCEEDED"))


# ---------------------------------------------------------------- transport errors


async def test_http_error_status_raises_provider_unavailable() -> None:
    with pytest.raises(ProviderUnavailableError, match="HTTPStatusError"):
        await translate(lambda _: httpx.Response(503))


async def test_timeout_raises_provider_unavailable() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        raise httpx.ReadTimeout("too slow", request=request)

    with pytest.raises(ProviderUnavailableError, match="timed out"):
        await translate(handler)


async def test_connection_error_raises_provider_unavailable() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("unreachable", request=request)

    with pytest.raises(ProviderUnavailableError, match="ConnectError"):
        await translate(handler)


@pytest.mark.parametrize(
    "response",
    [
        httpx.Response(200, text="<html>maintenance</html>"),
        httpx.Response(200, json={"unexpected": True}),
    ],
)
async def test_malformed_response_raises_provider_unavailable(response: httpx.Response) -> None:
    with pytest.raises(ProviderUnavailableError, match="unexpected response format"):
        await translate(lambda _: response)


async def test_one_failing_chunk_fails_the_translation_with_a_domain_error() -> None:
    text = " ".join(f"Sentence {i} talks about something rather interesting." for i in range(40))
    calls = 0

    def handler(request: httpx.Request) -> httpx.Response:
        nonlocal calls
        calls += 1
        return httpx.Response(500) if calls == 2 else ok("x")

    with pytest.raises(ProviderUnavailableError):
        await translate(handler, text=text)


async def test_error_messages_never_contain_the_users_text() -> None:
    private_text = "my private diary entry"

    with pytest.raises(ProviderUnavailableError) as caught:
        await translate(lambda _: httpx.Response(500), text=private_text)

    assert private_text not in str(caught.value)
    assert "diary" not in json.dumps(vars(caught.value))
