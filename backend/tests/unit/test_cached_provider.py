from app.domain.models import ProviderStatus, TranslationRequest
from app.infrastructure.cache.memory_cache import MemoryCache
from app.infrastructure.providers.cached import CachedTranslationProvider, cache_key
from app.services.translation_service import TranslationService
from tests.fakes import FakeDetector, FakeProvider

TTL = 60


def make(
    inner: FakeProvider | None = None,
) -> tuple[CachedTranslationProvider, FakeProvider, MemoryCache]:
    inner = inner or FakeProvider("inner")
    cache = MemoryCache(100)
    return CachedTranslationProvider(inner, cache, TTL), inner, cache


async def test_second_identical_request_is_served_from_cache() -> None:
    cached, inner, _ = make()

    first = await cached.translate("Hello", "en", "fr")
    second = await cached.translate("Hello", "en", "fr")

    assert second.translated_text == first.translated_text
    assert second.provider == "inner"
    assert len(inner.calls) == 1


async def test_cache_hit_through_the_service() -> None:
    cached, inner, _ = make()
    service = TranslationService([cached], FakeDetector("en"))
    request = TranslationRequest(text="Hello", source_lang="en", target_lang="fr")

    await service.translate(request)
    result = await service.translate(request)

    assert result.translated_text == "[inner:fr] Hello"
    assert len(inner.calls) == 1


async def test_different_languages_or_text_are_cached_separately() -> None:
    cached, inner, _ = make()

    await cached.translate("Hello", "en", "fr")
    await cached.translate("Hello", "en", "de")
    await cached.translate("Hello!", "en", "fr")

    assert len(inner.calls) == 3


async def test_auto_detect_requests_are_not_cached() -> None:
    cached, inner, cache = make()

    await cached.translate("Hello", None, "fr")
    await cached.translate("Hello", None, "fr")

    assert len(inner.calls) == 2
    assert len(cache) == 0


async def test_corrupt_cache_entry_is_treated_as_a_miss() -> None:
    cached, inner, cache = make()
    await cache.set(cache_key("inner", "en", "fr", "Hello"), "not json", TTL)

    result = await cached.translate("Hello", "en", "fr")

    assert result.translated_text == "[inner:fr] Hello"
    assert len(inner.calls) == 1


def test_cache_key_hides_the_text_and_depends_on_every_input() -> None:
    key = cache_key("nllb", "en", "fr", "my secret diary")

    assert "secret" not in key
    assert len(key) == 64
    assert key != cache_key("mymemory", "en", "fr", "my secret diary")
    assert key != cache_key("nllb", "en", "de", "my secret diary")


def test_decorator_exposes_the_wrapped_provider() -> None:
    inner = FakeProvider("inner", status=ProviderStatus.LOADING)
    cached, _, _ = make(inner)

    assert cached.name == "inner"
    assert cached.status() is ProviderStatus.LOADING
    assert cached.supported_languages() == inner.supported_languages()
