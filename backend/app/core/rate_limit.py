"""Per-client rate limiting on top of the `limits` library.

Counters live in a pluggable storage: in memory by default (one instance), or
Redis via `RATE_LIMIT_STORAGE_URI` so several instances share the same limits
and the API stays stateless.
"""

import math
import time
from collections.abc import Mapping
from enum import StrEnum
from typing import Final

from limits import RateLimitItem, parse
from limits.aio.storage import Storage
from limits.aio.strategies import MovingWindowRateLimiter
from limits.storage import storage_from_string

MIN_RETRY_AFTER_SECONDS: Final = 1


class RateLimitScope(StrEnum):
    """Independent buckets: translating is costlier than reading metadata."""

    TRANSLATE = "translate"
    DEFAULT = "default"


class RateLimitExceededError(Exception):
    """The client sent too many requests in the current window."""

    def __init__(self, retry_after_seconds: int) -> None:
        super().__init__(f"Rate limit exceeded; retry after {retry_after_seconds}s")
        self.retry_after_seconds = retry_after_seconds


class RateLimiter:
    """Moving-window limiter: smoother than fixed windows, which allow bursts at the edges."""

    def __init__(self, storage_uri: str, policies: Mapping[RateLimitScope, str]) -> None:
        storage = storage_from_string(storage_uri)
        if not isinstance(storage, Storage):
            msg = "Rate limiting needs an async storage URI (async+memory://, async+redis://...)."
            raise TypeError(msg)
        self._strategy = MovingWindowRateLimiter(storage)
        self._policies: dict[RateLimitScope, RateLimitItem] = {
            scope: parse(limit) for scope, limit in policies.items()
        }

    async def check(self, scope: RateLimitScope, client_id: str) -> None:
        """Count one request; raise `RateLimitExceededError` if the client is over its limit."""
        limit = self._policies[scope]
        if await self._strategy.hit(limit, scope.value, client_id):
            return
        stats = await self._strategy.get_window_stats(limit, scope.value, client_id)
        retry_after = math.ceil(stats.reset_time - time.time())
        raise RateLimitExceededError(max(retry_after, MIN_RETRY_AFTER_SECONDS))
