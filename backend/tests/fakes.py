"""Test doubles for the domain ports (no network, no models, fully deterministic)."""

from collections.abc import Sequence

from app.domain.languages import SUPPORTED_LANGUAGES, Language
from app.domain.models import TranslationResult


class FakeProvider:
    """A `TranslationProvider` that records calls and can be told to fail."""

    def __init__(
        self,
        name: str = "fake",
        *,
        error: Exception | None = None,
        languages: Sequence[Language] = SUPPORTED_LANGUAGES,
    ) -> None:
        self._name = name
        self._error = error
        self._languages = languages
        self.calls: list[tuple[str, str | None, str]] = []

    @property
    def name(self) -> str:
        return self._name

    async def translate(self, text: str, source: str | None, target: str) -> TranslationResult:
        self.calls.append((text, source, target))
        if self._error is not None:
            raise self._error
        return TranslationResult(
            translated_text=f"[{self._name}:{target}] {text}",
            provider=self._name,
            latency_ms=1,
        )

    def supported_languages(self) -> Sequence[Language]:
        return self._languages


class FakeDetector:
    """A `LanguageDetector` that returns a fixed answer."""

    def __init__(self, result: str | None) -> None:
        self._result = result
        self.calls = 0

    def detect(self, text: str) -> str | None:
        self.calls += 1
        return self._result


def languages(*codes: str) -> list[Language]:
    """Build a small language list for providers with limited support."""
    return [Language(code=code, name=code) for code in codes]
