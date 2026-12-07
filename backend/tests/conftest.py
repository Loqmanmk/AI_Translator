from collections.abc import AsyncIterator

import pytest
from fastapi import FastAPI
from httpx import ASGITransport, AsyncClient

from app.api.deps import get_translation_service
from app.core.config import Environment, Settings
from app.main import create_app
from app.services.translation_service import TranslationService
from tests.fakes import FakeDetector, FakeProvider

ALLOWED_ORIGIN = "http://allowed.test"


@pytest.fixture(autouse=True)
def _no_real_model(monkeypatch: pytest.MonkeyPatch) -> None:
    """Never download or load the 2.5 GB NLLB model in tests (also in CI).

    Any app started by a test uses MyMemory (whose network calls are mocked or
    overridden); NLLB is tested with a fake engine instead.
    """
    monkeypatch.setenv("TRANSLATION_PROVIDERS", "mymemory")
    monkeypatch.setenv("CACHE_URL", "memory://")
    # Each app gets its own empty in-memory database (Section 8: in-memory SQLite).
    monkeypatch.setenv("DATABASE_URL", "sqlite+aiosqlite:///:memory:")


@pytest.fixture
def settings() -> Settings:
    return Settings(app_env=Environment.TEST, cors_origins=[ALLOWED_ORIGIN])


@pytest.fixture
def primary() -> FakeProvider:
    return FakeProvider("primary")


@pytest.fixture
def backup() -> FakeProvider:
    return FakeProvider("backup")


@pytest.fixture
def detector() -> FakeDetector:
    return FakeDetector("en")


@pytest.fixture
def service(
    primary: FakeProvider, backup: FakeProvider, detector: FakeDetector
) -> TranslationService:
    return TranslationService([primary, backup], detector)


def use_service(app: FastAPI, service: TranslationService) -> None:
    """Replace the real (network-backed) service with one built from fakes."""
    app.dependency_overrides[get_translation_service] = lambda: service


@pytest.fixture
def app(settings: Settings, service: TranslationService) -> FastAPI:
    application = create_app(settings)
    use_service(application, service)
    return application


@pytest.fixture
async def client(app: FastAPI) -> AsyncIterator[AsyncClient]:
    transport = ASGITransport(app=app)
    async with (
        app.router.lifespan_context(app),
        AsyncClient(transport=transport, base_url="http://testserver") as http_client,
    ):
        yield http_client
