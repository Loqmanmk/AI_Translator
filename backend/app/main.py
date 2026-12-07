"""Application factory and lifespan.

`create_app` is a factory (run with `uvicorn --factory`) so tests can build an
app with their own settings, and so importing this module has no side effects.
"""

import asyncio
import logging
from collections.abc import AsyncIterator
from contextlib import AsyncExitStack, asynccontextmanager
from functools import partial

import httpx
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.deps import (
    build_providers,
    create_rate_limiter,
    create_translation_service,
    open_history_service,
)
from app.api.errors import EXCEPTION_HANDLERS
from app.api.middleware import RequestContextMiddleware, SecurityHeadersMiddleware
from app.api.v1.router import api_router
from app.core.config import Settings, get_settings
from app.core.constants import (
    API_V1_PREFIX,
    CORS_ALLOWED_HEADERS,
    CORS_ALLOWED_METHODS,
    CORS_MAX_AGE_SECONDS,
    DOCS_URL,
    HTTP_MAX_CONNECTIONS,
    HTTP_MAX_KEEPALIVE_CONNECTIONS,
    LOGGER_NAME,
    OPENAPI_URL,
    REQUEST_ID_HEADER,
    USER_AGENT_PRODUCT,
)
from app.core.logging import configure_logging
from app.core.readiness import ReadinessRegistry
from app.domain.interfaces import TranslationProvider, WarmableProvider
from app.domain.models import ProviderStatus
from app.infrastructure.cache import open_cache
from app.infrastructure.detection.langdetect_detector import LangdetectDetector

logger = logging.getLogger(LOGGER_NAME)


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    """Create process-wide resources once at startup and release them on shutdown.

    One HTTP client (one connection pool) and one cache are shared by all providers.
    Providers that need warming up (the local model) load in the background, so the
    API answers immediately and falls back to other providers meanwhile.
    """
    settings: Settings = app.state.settings
    app.state.readiness = ReadinessRegistry()
    app.state.rate_limiter = create_rate_limiter(settings)
    async with AsyncExitStack() as stack:
        http_client = await stack.enter_async_context(_create_http_client(settings))
        cache = await stack.enter_async_context(
            open_cache(settings.cache_url, settings.cache_max_entries)
        )
        detector = await asyncio.to_thread(LangdetectDetector)
        providers = build_providers(settings, http_client, detector)
        app.state.translation_service = create_translation_service(
            providers, detector, cache, settings
        )
        app.state.history_service = await stack.enter_async_context(
            open_history_service(settings.database_url)
        )
        warmups = _start_warmups(providers, app.state.readiness)
        stack.callback(_cancel_all, warmups)
        logger.info(
            "startup",
            extra={
                "app_env": settings.app_env.value,
                "version": settings.app_version,
                "providers": [provider.name for provider in providers],
            },
        )
        yield
    logger.info("shutdown")


def _start_warmups(
    providers: list[TranslationProvider], readiness: ReadinessRegistry
) -> list[asyncio.Task[None]]:
    """Load warmable providers in the background and report progress via /ready.

    Readiness waits until loading has *finished* (successfully or not): an instance
    whose model failed to load still serves translations through the fallbacks.
    """
    tasks: list[asyncio.Task[None]] = []
    for provider in providers:
        if isinstance(provider, WarmableProvider):
            tasks.append(asyncio.create_task(provider.load(), name=f"load-{provider.name}"))
            readiness.register(f"{provider.name}_model", partial(_finished_loading, provider))
    return tasks


def _finished_loading(provider: TranslationProvider) -> bool:
    return provider.status() is not ProviderStatus.LOADING


def _cancel_all(tasks: list[asyncio.Task[None]]) -> None:
    for task in tasks:
        task.cancel()


def _create_http_client(settings: Settings) -> httpx.AsyncClient:
    """Outbound client with explicit timeouts and pool limits (never wait forever)."""
    return httpx.AsyncClient(
        timeout=settings.http_timeout_seconds,
        limits=httpx.Limits(
            max_connections=HTTP_MAX_CONNECTIONS,
            max_keepalive_connections=HTTP_MAX_KEEPALIVE_CONNECTIONS,
        ),
        headers={"User-Agent": f"{USER_AGENT_PRODUCT}/{settings.app_version}"},
        follow_redirects=False,
    )


def create_app(settings: Settings | None = None) -> FastAPI:
    """Build a fully configured application.

    Settings are validated here, so a misconfigured deployment fails at startup.
    """
    settings = settings or get_settings()
    configure_logging(settings.log_level)

    app = FastAPI(
        title=settings.app_name,
        version=settings.app_version,
        lifespan=lifespan,
        docs_url=DOCS_URL,
        redoc_url=None,
        openapi_url=OPENAPI_URL,
        exception_handlers=EXCEPTION_HANDLERS,
    )
    app.state.settings = settings
    _add_middleware(app, settings)
    app.include_router(api_router, prefix=API_V1_PREFIX)
    return app


def _add_middleware(app: FastAPI, settings: Settings) -> None:
    """Register middleware from innermost to outermost (Starlette runs the last one first).

    Request context is outermost so its access log and error safety net cover
    everything, including CORS preflight responses.
    """
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_methods=list(CORS_ALLOWED_METHODS),
        allow_headers=list(CORS_ALLOWED_HEADERS),
        expose_headers=[REQUEST_ID_HEADER],
        allow_credentials=False,
        max_age=CORS_MAX_AGE_SECONDS,
    )
    app.add_middleware(SecurityHeadersMiddleware, hsts=settings.is_production)
    app.add_middleware(RequestContextMiddleware)
