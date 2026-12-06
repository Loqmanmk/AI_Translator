"""Cache backends behind the domain `Cache` port, selected by `CACHE_URL`."""

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from app.domain.interfaces import Cache
from app.infrastructure.cache.memory_cache import MemoryCache
from app.infrastructure.cache.redis_cache import RedisCache

MEMORY_SCHEME = "memory://"


@asynccontextmanager
async def open_cache(url: str, max_entries: int) -> AsyncIterator[Cache]:
    """Open the cache named by `url` and close its connections on exit.

    Switching from memory to Redis is configuration only; no code changes.
    """
    if url.startswith(MEMORY_SCHEME):
        yield MemoryCache(max_entries)
        return
    cache = RedisCache.from_url(url)
    try:
        yield cache
    finally:
        await cache.aclose()
