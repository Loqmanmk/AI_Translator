import pytest

from app.core.rate_limit import RateLimiter, RateLimitExceededError, RateLimitScope

POLICIES = {RateLimitScope.TRANSLATE: "2/minute", RateLimitScope.DEFAULT: "5/minute"}


async def test_allows_requests_up_to_the_limit_then_blocks() -> None:
    limiter = RateLimiter("async+memory://", POLICIES)

    await limiter.check(RateLimitScope.TRANSLATE, "client")
    await limiter.check(RateLimitScope.TRANSLATE, "client")
    with pytest.raises(RateLimitExceededError) as caught:
        await limiter.check(RateLimitScope.TRANSLATE, "client")

    assert 1 <= caught.value.retry_after_seconds <= 60


async def test_clients_and_scopes_are_counted_separately() -> None:
    limiter = RateLimiter("async+memory://", POLICIES)
    for _ in range(2):
        await limiter.check(RateLimitScope.TRANSLATE, "a")

    await limiter.check(RateLimitScope.TRANSLATE, "b")
    await limiter.check(RateLimitScope.DEFAULT, "a")


def test_rejects_synchronous_storage() -> None:
    with pytest.raises(TypeError, match="async storage"):
        RateLimiter("memory://", POLICIES)
