"""Google Cloud Translation (v2 REST), used only when GOOGLE_API_KEY is set."""

import time
from collections.abc import Sequence
from http import HTTPStatus
from typing import Final

import httpx
from pydantic import BaseModel, Field, SecretStr, ValidationError

from app.core.exceptions import ProviderUnavailableError, UnsupportedLanguageError
from app.domain.languages import (
    SUPPORTED_LANGUAGES,
    Language,
    is_supported_language,
    normalize_language_code,
)
from app.domain.models import ProviderStatus, TranslationResult

GOOGLE_NAME: Final = "google"
GOOGLE_DEFAULT_BASE_URL: Final = "https://translation.googleapis.com"
_TRANSLATE_PATH: Final = "/language/translate/v2"
# The key travels in a header, not in the URL, so it never appears in logs or errors.
_API_KEY_HEADER: Final = "X-Goog-Api-Key"
_LANGUAGE_ERROR_MARKER: Final = "language"
_MS_PER_SECOND: Final = 1000


class _GoogleTranslation(BaseModel):
    translated_text: str = Field(alias="translatedText")
    detected_source_language: str | None = Field(default=None, alias="detectedSourceLanguage")


class _GoogleData(BaseModel):
    translations: list[_GoogleTranslation] = Field(min_length=1)


class _GoogleResponse(BaseModel):
    data: _GoogleData


class GoogleTranslateProvider:
    """Strategy + Adapter over Google Cloud Translation (higher quality, paid)."""

    def __init__(
        self,
        client: httpx.AsyncClient,
        api_key: SecretStr,
        *,
        base_url: str = GOOGLE_DEFAULT_BASE_URL,
    ) -> None:
        self._client = client
        self._api_key = api_key
        self._url = f"{base_url.rstrip('/')}{_TRANSLATE_PATH}"

    @property
    def name(self) -> str:
        """Provider identifier."""
        return GOOGLE_NAME

    def supported_languages(self) -> Sequence[Language]:
        """Google covers every language in the catalogue."""
        return SUPPORTED_LANGUAGES

    def status(self) -> ProviderStatus:
        """Report available: a remote API has nothing to warm up (failures surface per request)."""
        return ProviderStatus.AVAILABLE

    async def translate(self, text: str, source: str | None, target: str) -> TranslationResult:
        """Translate in one request (Google accepts far more than our 5,000-character limit)."""
        started = time.perf_counter()
        body: dict[str, object] = {"q": [text], "target": target, "format": "text"}
        if source:
            body["source"] = source
        translation = await self._request(body)
        return TranslationResult(
            translated_text=translation.translated_text,
            detected_source_lang=None if source else _detected(translation),
            provider=self.name,
            latency_ms=round((time.perf_counter() - started) * _MS_PER_SECOND),
        )

    async def _request(self, body: dict[str, object]) -> _GoogleTranslation:
        headers = {_API_KEY_HEADER: self._api_key.get_secret_value()}
        try:
            response = await self._client.post(self._url, json=body, headers=headers)
        except httpx.TimeoutException as exc:
            raise ProviderUnavailableError(self.name, "request timed out") from exc
        except httpx.HTTPError as exc:
            raise ProviderUnavailableError(self.name, type(exc).__name__) from exc
        self._raise_for_status(response)
        try:
            return _GoogleResponse.model_validate_json(response.content).data.translations[0]
        except ValidationError as exc:
            raise ProviderUnavailableError(self.name, "unexpected response format") from exc

    def _raise_for_status(self, response: httpx.Response) -> None:
        if response.is_success:
            return
        if (
            response.status_code == HTTPStatus.BAD_REQUEST
            and _LANGUAGE_ERROR_MARKER in response.text.lower()
        ):
            raise UnsupportedLanguageError("language pair", provider=self.name)
        raise ProviderUnavailableError(self.name, f"status {response.status_code}")


def _detected(translation: _GoogleTranslation) -> str | None:
    if not translation.detected_source_language:
        return None
    code = normalize_language_code(translation.detected_source_language)
    return code if is_supported_language(code) else None
