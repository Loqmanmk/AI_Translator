"""Dependency injection: the composition root and the dependencies routers ask for.

This is the only module that knows which concrete classes implement the domain
ports. Routers receive collaborators through `Depends`, so tests can override
any of them (`app.dependency_overrides`).
"""

from collections.abc import Awaitable, Callable
from typing import Annotated, Final

import httpx
from fastapi import Depends, Request

from app.core.config import Settings
from app.core.rate_limit import RateLimiter, RateLimitScope
from app.core.readiness import ReadinessRegistry
from app.domain.interfaces import Cache, LanguageDetector, TranslationProvider
from app.infrastructure.providers.cached import CachedTranslationProvider
from app.infrastructure.providers.factory import ProviderContext, ProviderFactory
from app.services.translation_service import TranslationService

UNKNOWN_CLIENT: Final = "unknown"


# ---------------------------------------------------------------- composition root


def build_providers(
    settings: Settings, http_client: httpx.AsyncClient, detector: LanguageDetector
) -> list[TranslationProvider]:
    """Build the configured providers, in fallback order (raw, without cache)."""
    context = ProviderContext(settings=settings, http_client=http_client, detector=detector)
    return ProviderFactory().create_all(settings.translation_providers, context)


def create_translation_service(
    providers: list[TranslationProvider],
    detector: LanguageDetector,
    cache: Cache,
    settings: Settings,
) -> TranslationService:
    """Wrap every provider in the cache decorator and hand them to the service."""
    cached: list[TranslationProvider] = [
        CachedTranslationProvider(provider, cache, settings.cache_ttl_seconds)
        for provider in providers
    ]
    return TranslationService(cached, detector)


def create_rate_limiter(settings: Settings) -> RateLimiter:
    """Build the limiter with one policy per scope."""
    return RateLimiter(
        settings.rate_limit_storage_uri,
        {
            RateLimitScope.TRANSLATE: settings.rate_limit_translate,
            RateLimitScope.DEFAULT: settings.rate_limit_default,
        },
    )


# ---------------------------------------------------------------- request dependencies


def get_readiness(request: Request) -> ReadinessRegistry:
    """Return the readiness registry created during application startup."""
    registry: ReadinessRegistry = request.app.state.readiness
    return registry


def get_translation_service(request: Request) -> TranslationService:
    """Return the process-wide translation service created at startup."""
    service: TranslationService = request.app.state.translation_service
    return service


TranslationServiceDep = Annotated[TranslationService, Depends(get_translation_service)]


def rate_limited(scope: RateLimitScope) -> Callable[[Request], Awaitable[None]]:
    """Build a dependency that counts the request against the client's limit for `scope`."""

    async def check_rate_limit(request: Request) -> None:
        limiter: RateLimiter = request.app.state.rate_limiter
        # Behind the production proxy, uvicorn has already resolved the real client IP.
        client_id = request.client.host if request.client else UNKNOWN_CLIENT
        await limiter.check(scope, client_id)

    return check_rate_limit
