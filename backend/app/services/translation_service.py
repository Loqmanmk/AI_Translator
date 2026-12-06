"""Translation use case: validate, detect the source language, translate with fallback."""

import asyncio
import logging
from collections.abc import Sequence
from typing import Final

from app.core.constants import LOGGER_NAME
from app.core.exceptions import (
    LanguageNotDetectedError,
    ProviderNotFoundError,
    ProviderUnavailableError,
    TextTooLongError,
    TranslationError,
    UnsupportedLanguageError,
)
from app.domain.interfaces import LanguageDetector, TranslationProvider
from app.domain.languages import SUPPORTED_LANGUAGES, Language, is_supported_language
from app.domain.models import (
    MAX_TEXT_LENGTH,
    ProviderInfo,
    ProviderStatus,
    TranslationRequest,
    TranslationResult,
)

logger = logging.getLogger(LOGGER_NAME)

# Reported as the provider when source and target are the same language and the
# text is returned unchanged (no provider is called).
PASSTHROUGH_PROVIDER: Final = "none"
# Reported in errors when no provider could even be tried.
NO_PROVIDER: Final = "any"

type _FallbackError = ProviderUnavailableError | UnsupportedLanguageError


class TranslationService:
    """Orchestrates a translation; knows nothing about HTTP or about any concrete provider.

    Providers are tried in order (Chain of Responsibility): the one the caller
    asked for first, then the others as fallbacks. Only provider failures trigger
    a fallback; invalid requests fail immediately. Adding a provider never
    requires editing this class (Open/Closed): it is simply injected.
    """

    def __init__(
        self,
        providers: Sequence[TranslationProvider],
        detector: LanguageDetector,
        *,
        max_text_length: int = MAX_TEXT_LENGTH,
    ) -> None:
        if not providers:
            msg = "TranslationService needs at least one provider."
            raise ValueError(msg)
        self._providers = {provider.name: provider for provider in providers}
        self._supported = {
            provider.name: frozenset(lang.code for lang in provider.supported_languages())
            for provider in providers
        }
        self._detector = detector
        self._max_text_length = max_text_length

    @property
    def provider_names(self) -> list[str]:
        """Configured providers, in fallback order."""
        return list(self._providers)

    def describe_providers(self) -> list[ProviderInfo]:
        """Describe providers in fallback order; the first is used when none is requested."""
        default = next(iter(self._providers))
        return [
            ProviderInfo(name=name, status=provider.status(), is_default=name == default)
            for name, provider in self._providers.items()
        ]

    def supported_languages(self, provider: str | None = None) -> list[Language]:
        """Languages offered by one provider, or by at least one provider when None.

        Always returned in catalogue order (by name) so the UI lists are stable.
        """
        if provider is None:
            codes = frozenset[str]().union(*self._supported.values())
        elif provider in self._supported:
            codes = self._supported[provider]
        else:
            raise ProviderNotFoundError(provider)
        return [language for language in SUPPORTED_LANGUAGES if language.code in codes]

    async def translate(self, request: TranslationRequest) -> TranslationResult:
        """Translate the request, auto-detecting the source language when it is missing."""
        self._validate(request)
        source = request.source_lang or await self._detect(request.text)
        detected = None if request.source_lang else source
        if source == request.target_lang:
            return TranslationResult(
                translated_text=request.text,
                detected_source_lang=detected,
                provider=PASSTHROUGH_PROVIDER,
                latency_ms=0,
            )
        result = await self._translate_with_fallback(request, source)
        return result.model_copy(update={"detected_source_lang": detected})

    def _validate(self, request: TranslationRequest) -> None:
        """Enforce business rules before any work is done."""
        if len(request.text) > self._max_text_length:
            raise TextTooLongError(len(request.text), self._max_text_length)
        for code in (request.source_lang, request.target_lang):
            if code is not None and not is_supported_language(code):
                raise UnsupportedLanguageError(code)
        if request.provider is not None and request.provider not in self._providers:
            raise ProviderNotFoundError(request.provider)

    async def _detect(self, text: str) -> str:
        """Detect the source language in a worker thread (detection is CPU-bound)."""
        code = await asyncio.to_thread(self._detector.detect, text)
        if code is None:
            raise LanguageNotDetectedError
        if not is_supported_language(code):
            raise UnsupportedLanguageError(code)
        return code

    async def _translate_with_fallback(
        self, request: TranslationRequest, source: str
    ) -> TranslationResult:
        """Try each capable, ready provider in order until one succeeds."""
        capable = self._candidates(request.provider, source, request.target_lang)
        if not capable:
            raise UnsupportedLanguageError(f"{source}->{request.target_lang}")
        # A provider that is still loading (or failed to load) is skipped, not tried.
        ready = [p for p in capable if p.status() is ProviderStatus.AVAILABLE]
        last_error: TranslationError = ProviderUnavailableError(
            NO_PROVIDER, "no capable provider is ready"
        )
        for provider in ready:
            try:
                return await provider.translate(request.text, source, request.target_lang)
            except (ProviderUnavailableError, UnsupportedLanguageError) as error:
                self._log_fallback(provider.name, error)
                last_error = error
        raise last_error

    def _candidates(
        self, preferred: str | None, source: str, target: str
    ) -> list[TranslationProvider]:
        """List providers supporting the pair, with the preferred one first."""
        ordered = sorted(self._providers.values(), key=lambda p: p.name != preferred)
        return [p for p in ordered if {source, target} <= self._supported[p.name]]

    @staticmethod
    def _log_fallback(provider: str, error: _FallbackError) -> None:
        logger.warning(
            "provider_failed",
            extra={"provider": provider, "error_code": error.code, "reason": str(error)},
        )
