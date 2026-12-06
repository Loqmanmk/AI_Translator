"""Test doubles for the domain ports (no network, no models, fully deterministic)."""

from collections.abc import Sequence

from app.domain.languages import SUPPORTED_LANGUAGES, Language
from app.domain.models import ProviderStatus, TranslationResult


class FakeProvider:
    """A `TranslationProvider` that records calls and can be told to fail."""

    def __init__(
        self,
        name: str = "fake",
        *,
        error: Exception | None = None,
        languages: Sequence[Language] = SUPPORTED_LANGUAGES,
        status: ProviderStatus = ProviderStatus.AVAILABLE,
    ) -> None:
        self._name = name
        self._error = error
        self._languages = languages
        self.current_status = status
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

    def status(self) -> ProviderStatus:
        return self.current_status


class FakeDetector:
    """A `LanguageDetector` that returns a fixed answer."""

    def __init__(self, result: str | None) -> None:
        self._result = result
        self.calls = 0

    def detect(self, text: str) -> str | None:
        self.calls += 1
        return self._result


class FakeNllbEngine:
    """Stands in for the real model: 'translates' by tagging text with the target code."""

    def __init__(self, *, load_error: Exception | None = None) -> None:
        self._load_error = load_error
        self.loaded = False
        self.batches: list[tuple[list[str], str, str]] = []
        self.translate_error: Exception | None = None

    def load(self) -> None:
        if self._load_error is not None:
            raise self._load_error
        self.loaded = True

    def translate_batch(self, texts: Sequence[str], source: str, target: str) -> list[str]:
        if self.translate_error is not None:
            raise self.translate_error
        self.batches.append((list(texts), source, target))
        return [f"<{target}>{text}" for text in texts]


def languages(*codes: str) -> list[Language]:
    """Build a small language list for providers with limited support."""
    return [Language(code=code, name=code) for code in codes]
