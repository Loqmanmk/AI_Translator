from typing import Any

import pytest
from redis.exceptions import ConnectionError as RedisConnectionError

from app.infrastructure.cache import open_cache
from app.infrastructure.cache.memory_cache import MemoryCache
from app.infrastructure.cache.redis_cache import KEY_PREFIX, RedisCache


class FakeClock:
    def __init__(self) -> None:
        self.now = 1000.0

    def __call__(self) -> float:
        return self.now


# ---------------------------------------------------------------- memory


async def test_memory_cache_returns_stored_values() -> None:
    cache = MemoryCache(10)

    await cache.set("k", "v", ttl_seconds=60)

    assert await cache.get("k") == "v"
    assert await cache.get("missing") is None


async def test_memory_cache_entries_expire() -> None:
    clock = FakeClock()
    cache = MemoryCache(10, clock=clock)
    await cache.set("k", "v", ttl_seconds=60)

    clock.now += 61

    assert await cache.get("k") is None
    assert len(cache) == 0


async def test_memory_cache_evicts_least_recently_used() -> None:
    cache = MemoryCache(2)
    await cache.set("a", "1", ttl_seconds=60)
    await cache.set("b", "2", ttl_seconds=60)
    await cache.get("a")  # "a" is now the most recently used

    await cache.set("c", "3", ttl_seconds=60)

    assert await cache.get("a") == "1"
    assert await cache.get("b") is None
    assert await cache.get("c") == "3"


def test_memory_cache_needs_room_for_one_entry() -> None:
    with pytest.raises(ValueError, match="at least 1"):
        MemoryCache(0)


# ---------------------------------------------------------------- redis


class FakeRedis:
    def __init__(self, *, error: Exception | None = None) -> None:
        self.store: dict[str, tuple[str, int | None]] = {}
        self.error = error
        self.closed = False

    async def get(self, key: str) -> Any:
        if self.error:
            raise self.error
        entry = self.store.get(key)
        return entry[0] if entry else None

    async def set(self, key: str, value: str, ex: int | None = None) -> None:
        if self.error:
            raise self.error
        self.store[key] = (value, ex)

    async def aclose(self) -> None:
        self.closed = True


async def test_redis_cache_prefixes_keys_and_sets_expiry() -> None:
    client = FakeRedis()
    cache = RedisCache(client)  # type: ignore[arg-type]

    await cache.set("k", "v", ttl_seconds=30)

    assert client.store == {f"{KEY_PREFIX}k": ("v", 30)}
    assert await cache.get("k") == "v"


async def test_redis_outage_degrades_to_cache_misses() -> None:
    cache = RedisCache(FakeRedis(error=RedisConnectionError("down")))  # type: ignore[arg-type]

    await cache.set("k", "v", ttl_seconds=30)  # does not raise

    assert await cache.get("k") is None


# ---------------------------------------------------------------- selection by URL


async def test_open_cache_selects_backend_from_url() -> None:
    async with open_cache("memory://", max_entries=5) as memory:
        assert isinstance(memory, MemoryCache)
    async with open_cache("redis://cache.invalid:6379/0", max_entries=5) as redis:
        assert isinstance(redis, RedisCache)
