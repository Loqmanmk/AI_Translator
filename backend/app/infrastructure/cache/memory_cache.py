"""In-process LRU cache with per-entry expiry."""

import time
from collections import OrderedDict
from collections.abc import Callable


class MemoryCache:
    """Least-recently-used cache with a time-to-live per entry.

    Bounded so memory use stays predictable. Lives in one process: each instance
    has its own copy (use Redis to share a cache between instances). No lock is
    needed because it is only used from the event loop thread.
    """

    def __init__(self, max_entries: int, clock: Callable[[], float] = time.monotonic) -> None:
        if max_entries < 1:
            msg = "max_entries must be at least 1."
            raise ValueError(msg)
        self._max_entries = max_entries
        self._clock = clock
        self._entries: OrderedDict[str, tuple[float, str]] = OrderedDict()

    async def get(self, key: str) -> str | None:
        """Return a live entry and mark it as recently used."""
        entry = self._entries.get(key)
        if entry is None:
            return None
        expires_at, value = entry
        if expires_at <= self._clock():
            del self._entries[key]
            return None
        self._entries.move_to_end(key)
        return value

    async def set(self, key: str, value: str, ttl_seconds: int) -> None:
        """Store an entry, evicting the least recently used ones when full."""
        self._entries[key] = (self._clock() + ttl_seconds, value)
        self._entries.move_to_end(key)
        while len(self._entries) > self._max_entries:
            self._entries.popitem(last=False)

    def __len__(self) -> int:
        return len(self._entries)
