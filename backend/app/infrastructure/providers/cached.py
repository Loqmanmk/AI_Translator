"""Caching decorator for any translation provider."""

import hashlib
import json
import time
from collections.abc import Sequence
from typing import Final

from pydantic import ValidationError

from app.domain.interfaces import Cache, TranslationProvider
from app.domain.languages import Language
from app.domain.models import ProviderStatus, TranslationResult

# Bump when the cached value format changes, so old entries are ignored.
CACHE_KEY_VERSION: Final = "v1"
_MS_PER_SECOND: Final = 1000


def cache_key(provider: str, source: str, target: str, text: str) -> str:
    """Hash of everything that determines a translation.

    Hashing keeps the user's text out of cache keys, which are visible to anyone
    who can list keys in a shared Redis.
    """
    material = json.dumps([CACHE_KEY_VERSION, provider, source, target, text], ensure_ascii=False)
    return hashlib.sha256(material.encode("utf-8")).hexdigest()


class CachedTranslationProvider:
    """Decorator: adds a cache in front of a provider without the provider knowing.

    It implements the same `TranslationProvider` interface, so the service cannot
    tell the difference. Requests without a source language are not cached, because
    their result depends on auto-detection.
    """

    def __init__(self, inner: TranslationProvider, cache: Cache, ttl_seconds: int) -> None:
        self._inner = inner
        self._cache = cache
        self._ttl_seconds = ttl_seconds

    @property
    def name(self) -> str:
        """Same name as the wrapped provider."""
        return self._inner.name

    def supported_languages(self) -> Sequence[Language]:
        """Return the wrapped provider's languages."""
        return self._inner.supported_languages()

    def status(self) -> ProviderStatus:
        """Return the wrapped provider's status."""
        return self._inner.status()

    async def translate(self, text: str, source: str | None, target: str) -> TranslationResult:
        """Return a cached translation when there is one, otherwise translate and store it."""
        if source is None:
            return await self._inner.translate(text, source, target)
        key = cache_key(self.name, source, target, text)
        started = time.perf_counter()
        cached = await self._read(key)
        if cached is not None:
            elapsed_ms = round((time.perf_counter() - started) * _MS_PER_SECOND)
            return cached.model_copy(update={"latency_ms": elapsed_ms})
        result = await self._inner.translate(text, source, target)
        await self._cache.set(key, result.model_dump_json(), self._ttl_seconds)
        return result

    async def _read(self, key: str) -> TranslationResult | None:
        raw = await self._cache.get(key)
        if raw is None:
            return None
        try:
            return TranslationResult.model_validate_json(raw)
        except ValidationError:
            return None  # stale or corrupt entry: treat as a miss
