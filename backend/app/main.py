"""Application factory and lifespan.

`create_app` is a factory (run with `uvicorn --factory`) so tests can build an
app with their own settings, and so importing this module has no side effects.
"""

import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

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
    LOGGER_NAME,
    OPENAPI_URL,
    REQUEST_ID_HEADER,
)
from app.core.logging import configure_logging
from app.core.readiness import ReadinessRegistry

logger = logging.getLogger(LOGGER_NAME)


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    """Create process-wide resources once at startup and release them on shutdown."""
    settings: Settings = app.state.settings
    app.state.readiness = ReadinessRegistry()
    logger.info(
        "startup",
        extra={"app_env": settings.app_env.value, "version": settings.app_version},
    )
    yield
    logger.info("shutdown")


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
