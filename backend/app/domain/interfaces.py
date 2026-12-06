"""Ports (interfaces) the service depends on.

The service only knows these Protocols; concrete adapters live in
`app.infrastructure` and are injected. This keeps the dependency arrow pointing
inward and lets tests swap in fakes.
"""

from collections.abc import Sequence
from typing import Protocol

from app.domain.languages import Language
from app.domain.models import TranslationResult


class TranslationProvider(Protocol):
    """Strategy: one way of translating text (an HTTP API, a local model, ...).

    Contract every implementation must honour:

    - `source=None` means "detect the source language"; if the provider detects it,
      it reports it in `TranslationResult.detected_source_lang`.
    - Language codes are canonical catalogue codes (see `app.domain.languages`).
    - Transient failures (network, timeout, quota, malformed answer) raise
      `ProviderUnavailableError`; a rejected language raises `UnsupportedLanguageError`.
      Nothing else escapes, so the service can fall back to another provider.
    - The user's text is never logged.
    """

    @property
    def name(self) -> str:
        """Stable identifier, used in config, requests and results."""
        ...

    async def translate(self, text: str, source: str | None, target: str) -> TranslationResult:
        """Translate `text` from `source` (or auto-detect) into `target`."""
        ...

    def supported_languages(self) -> Sequence[Language]:
        """Languages this provider can translate from and to."""
        ...


class LanguageDetector(Protocol):
    """Identifies the language of a text.

    Implementations may be CPU-bound and synchronous; the service runs them in a
    worker thread so the event loop is never blocked.
    """

    def detect(self, text: str) -> str | None:
        """Return a canonical language code, or None when not confident enough."""
        ...
