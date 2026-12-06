"""MyMemory translation provider (free HTTP API, no key required).

Strategy: one interchangeable implementation of `TranslationProvider`.
Adapter: turns MyMemory's request limits and response format into our domain
model. Notably, MyMemory reports most errors with HTTP 200 and puts the error
message where the translation should be, so the body status is always checked.
"""

import asyncio
import html
import time
from collections.abc import Sequence
from typing import Final

import httpx
from pydantic import BaseModel, ConfigDict, Field, ValidationError

from app.core.exceptions import (
    ProviderUnavailableError,
    TranslationError,
    UnsupportedLanguageError,
)
from app.domain.languages import (
    SUPPORTED_LANGUAGES,
    Language,
    is_supported_language,
    normalize_language_code,
)
from app.domain.models import ProviderStatus, TranslationResult
from app.infrastructure.providers.chunking import chunk_text

MYMEMORY_NAME: Final = "mymemory"
MYMEMORY_DEFAULT_BASE_URL: Final = "https://api.mymemory.translated.net"
MAX_QUERY_BYTES: Final = 500  # documented limit of the `q` parameter
DEFAULT_MAX_CONCURRENCY: Final = 4  # parallel chunk requests, polite to a free API
_GET_PATH: Final = "/get"
_AUTODETECT: Final = "autodetect"
_STATUS_OK: Final = 200
_STATUS_QUOTA: Final = 429
_STATUS_REJECTED: Final = 403
_LANGUAGE_ERROR_MARKER: Final = "LANGUAGE"
_MS_PER_SECOND: Final = 1000


class _ResponseData(BaseModel):
    translated_text: str = Field(alias="translatedText")
    detected_language: str | None = Field(default=None, alias="detectedLanguage")


class _MyMemoryResponse(BaseModel):
    """The part of MyMemory's answer we rely on (validated at the boundary)."""

    model_config = ConfigDict(extra="ignore")

    response_data: _ResponseData = Field(alias="responseData")
    # Sent as a number on success and as a string ("403") on errors; coerced to int.
    response_status: int = Field(alias="responseStatus")
    quota_finished: bool | None = Field(default=None, alias="quotaFinished")
    response_details: str = Field(default="", alias="responseDetails")


class MyMemoryProvider:
    """Translate with the MyMemory API.

    The HTTP client is injected so one connection pool is shared by the whole app
    (and replaced by a mock transport in tests). Long texts are split into chunks
    that are translated concurrently, then reassembled in order.
    """

    def __init__(
        self,
        client: httpx.AsyncClient,
        *,
        base_url: str = MYMEMORY_DEFAULT_BASE_URL,
        email: str | None = None,
        max_concurrency: int = DEFAULT_MAX_CONCURRENCY,
    ) -> None:
        self._client = client
        self._url = f"{base_url.rstrip('/')}{_GET_PATH}"
        # MyMemory raises the free quota from 5,000 to 50,000 chars/day when it can reach you.
        self._email = email
        self._max_concurrency = max_concurrency

    @property
    def name(self) -> str:
        """Provider identifier."""
        return MYMEMORY_NAME

    def supported_languages(self) -> Sequence[Language]:
        """MyMemory covers every language in the catalogue."""
        return SUPPORTED_LANGUAGES

    def status(self) -> ProviderStatus:
        """Report available: a remote API has nothing to warm up (failures surface per request)."""
        return ProviderStatus.AVAILABLE

    async def translate(self, text: str, source: str | None, target: str) -> TranslationResult:
        """Translate text of any length by sending it in chunks MyMemory accepts."""
        started = time.perf_counter()
        chunked = chunk_text(text, MAX_QUERY_BYTES)
        langpair = f"{source or _AUTODETECT}|{target}"
        responses = await self._translate_chunks(chunked.chunks(), langpair)
        translated = chunked.rebuild(
            [html.unescape(r.response_data.translated_text) for r in responses]
        )
        return TranslationResult(
            translated_text=translated,
            detected_source_lang=None if source else _detected_language(responses),
            provider=self.name,
            latency_ms=round((time.perf_counter() - started) * _MS_PER_SECOND),
        )

    async def _translate_chunks(
        self, chunks: Sequence[str], langpair: str
    ) -> list[_MyMemoryResponse]:
        """Request all chunks concurrently (bounded), preserving their order."""
        semaphore = asyncio.Semaphore(self._max_concurrency)

        async def request_one(chunk: str) -> _MyMemoryResponse:
            async with semaphore:
                return await self._request(chunk, langpair)

        try:
            async with asyncio.TaskGroup() as group:
                tasks = [group.create_task(request_one(chunk)) for chunk in chunks]
        except ExceptionGroup as failures:
            raise _first_domain_error(failures, self.name) from None
        return [task.result() for task in tasks]

    async def _request(self, chunk: str, langpair: str) -> _MyMemoryResponse:
        """Send one chunk and translate transport problems into domain errors."""
        params = {"q": chunk, "langpair": langpair}
        if self._email:
            params["de"] = self._email
        try:
            response = await self._client.get(self._url, params=params)
            response.raise_for_status()
            payload = _MyMemoryResponse.model_validate_json(response.content)
        except httpx.TimeoutException as exc:
            raise ProviderUnavailableError(self.name, "request timed out") from exc
        except httpx.HTTPError as exc:
            # Only the exception type: its message contains the URL, i.e. the user's text.
            raise ProviderUnavailableError(self.name, type(exc).__name__) from exc
        except ValidationError as exc:
            raise ProviderUnavailableError(self.name, "unexpected response format") from exc
        self._raise_for_body_status(payload, langpair)
        return payload

    def _raise_for_body_status(self, payload: _MyMemoryResponse, langpair: str) -> None:
        """Turn errors reported inside a 200 response into domain errors."""
        status = payload.response_status
        if payload.quota_finished or status == _STATUS_QUOTA:
            raise ProviderUnavailableError(self.name, "daily quota exhausted")
        if (
            status == _STATUS_REJECTED
            and _LANGUAGE_ERROR_MARKER in payload.response_details.upper()
        ):
            raise UnsupportedLanguageError(langpair, provider=self.name)
        if status != _STATUS_OK:
            raise ProviderUnavailableError(self.name, f"status {status}")


def _detected_language(responses: Sequence[_MyMemoryResponse]) -> str | None:
    """MyMemory's own guess for the first chunk, if it is a language we offer."""
    if not responses or not responses[0].response_data.detected_language:
        return None
    code = normalize_language_code(responses[0].response_data.detected_language)
    return code if is_supported_language(code) else None


def _first_domain_error(failures: ExceptionGroup, provider: str) -> TranslationError:
    """Pick the error to report when concurrent chunk requests fail."""
    for error in failures.exceptions:
        if isinstance(error, TranslationError):
            return error
    return ProviderUnavailableError(provider, "unexpected error")
