"""Ports (interfaces) the service depends on.

The service only knows these Protocols; concrete adapters live in
`app.infrastructure` and are injected. This keeps the dependency arrow pointing
inward and lets tests swap in fakes. Interfaces are kept small (Interface
Segregation): a provider that needs warming up implements `WarmableProvider` in
addition to `TranslationProvider`; the others do not have to.
"""

from collections.abc import Sequence
from typing import Protocol, runtime_checkable
from uuid import UUID

from app.domain.languages import Language
from app.domain.models import HistoryItem, NewHistoryEntry, ProviderStatus, TranslationResult


class TranslationProvider(Protocol):
    """Strategy: one way of translating text (an HTTP API, a local model, ...).

    Contract every implementation must honour:

    - `source=None` means "detect the source language"; if the provider detects it,
      it reports it in `TranslationResult.detected_source_lang`.
    - Language codes are canonical catalogue codes (see `app.domain.languages`).
    - Transient failures (network, timeout, quota, malformed answer, not ready yet)
      raise `ProviderUnavailableError`; a rejected language raises
      `UnsupportedLanguageError`. Nothing else escapes, so the service can fall back.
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

    def status(self) -> ProviderStatus:
        """Whether the provider can take requests right now."""
        ...


@runtime_checkable
class WarmableProvider(Protocol):
    """A provider that must prepare itself (e.g. load a model) before it is available."""

    async def load(self) -> None:
        """Prepare the provider; must not raise (failures set status to unavailable)."""
        ...


class LanguageDetector(Protocol):
    """Identifies the language of a text.

    Implementations may be CPU-bound and synchronous; the service runs them in a
    worker thread so the event loop is never blocked.
    """

    def detect(self, text: str) -> str | None:
        """Return a canonical language code, or None when not confident enough."""
        ...


class Cache(Protocol):
    """Key-value cache with expiry. Failures must degrade to a miss, never to an error."""

    async def get(self, key: str) -> str | None:
        """Return the cached value, or None when missing or expired."""
        ...

    async def set(self, key: str, value: str, ttl_seconds: int) -> None:
        """Store a value for `ttl_seconds`."""
        ...


class HistoryRepository(Protocol):
    """Repository: stores translation history; every query is scoped to one client."""

    async def add(self, entry: NewHistoryEntry) -> HistoryItem:
        """Store an entry and return it with its id and timestamp."""
        ...

    async def list_recent(self, client_id: UUID, limit: int) -> list[HistoryItem]:
        """Return the client's newest entries first."""
        ...

    async def delete(self, client_id: UUID, item_id: int) -> bool:
        """Delete one of the client's entries; False if it is not theirs or missing."""
        ...

    async def prune(self, client_id: UUID, keep: int) -> int:
        """Delete all but the client's `keep` newest entries; return how many were deleted."""
        ...
