"""Redis-backed cache, shared by every API instance."""

import logging
from typing import Final, Self

from redis.asyncio import Redis
from redis.exceptions import RedisError

from app.core.constants import LOGGER_NAME

logger = logging.getLogger(LOGGER_NAME)

KEY_PREFIX: Final = "translator:cache:"


class RedisCache:
    """Cache in Redis. A Redis outage degrades to cache misses; translation keeps working."""

    def __init__(self, client: Redis) -> None:
        self._client = client

    @classmethod
    def from_url(cls, url: str) -> Self:
        """Connect lazily; the URL may contain a password, so it is never logged."""
        return cls(Redis.from_url(url, decode_responses=True))

    async def get(self, key: str) -> str | None:
        """Return the cached value, or None (also when Redis is unreachable)."""
        try:
            value = await self._client.get(f"{KEY_PREFIX}{key}")
        except RedisError as exc:
            logger.warning("cache_unavailable", extra={"error": type(exc).__name__})
            return None
        return value if isinstance(value, str) else None

    async def set(self, key: str, value: str, ttl_seconds: int) -> None:
        """Store the value with an expiry; failures are logged and ignored."""
        try:
            await self._client.set(f"{KEY_PREFIX}{key}", value, ex=ttl_seconds)
        except RedisError as exc:
            logger.warning("cache_unavailable", extra={"error": type(exc).__name__})

    async def aclose(self) -> None:
        """Close the connection pool."""
        await self._client.aclose()
