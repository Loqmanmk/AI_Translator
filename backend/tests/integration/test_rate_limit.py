from collections.abc import AsyncIterator

import pytest
from fastapi import FastAPI
from httpx import ASGITransport, AsyncClient

from app.core.config import Environment, Settings
from app.main import create_app
from app.services.translation_service import TranslationService
from tests.conftest import ALLOWED_ORIGIN, use_service

TRANSLATE_URL = "/api/v1/translate"
PAYLOAD = {"text": "Hello", "source_lang": "en", "target_lang": "fr"}


@pytest.fixture
def limited_app(service: TranslationService) -> FastAPI:
    app = create_app(
        Settings(
            app_env=Environment.TEST,
            cors_origins=[ALLOWED_ORIGIN],
            rate_limit_translate="2/minute",
            rate_limit_default="3/minute",
        )
    )
    use_service(app, service)
    return app


@pytest.fixture
async def limited_client(limited_app: FastAPI) -> AsyncIterator[AsyncClient]:
    async with (
        limited_app.router.lifespan_context(limited_app),
        _client(limited_app, "10.0.0.1") as c,
    ):
        yield c


def _client(app: FastAPI, ip: str) -> AsyncClient:
    return AsyncClient(transport=ASGITransport(app=app, client=(ip, 1234)), base_url="http://t")


async def test_translate_is_limited_with_retry_after(limited_client: AsyncClient) -> None:
    statuses = [
        (await limited_client.post(TRANSLATE_URL, json=PAYLOAD)).status_code for _ in range(2)
    ]
    blocked = await limited_client.post(TRANSLATE_URL, json=PAYLOAD)

    assert statuses == [200, 200]
    assert blocked.status_code == 429
    assert blocked.json()["error"]["code"] == "rate_limited"
    assert 1 <= int(blocked.headers["Retry-After"]) <= 60


async def test_limits_are_per_client_ip(limited_app: FastAPI, limited_client: AsyncClient) -> None:
    for _ in range(3):
        await limited_client.post(TRANSLATE_URL, json=PAYLOAD)

    async with _client(limited_app, "10.0.0.2") as other_client:
        other = await other_client.post(TRANSLATE_URL, json=PAYLOAD)

    assert other.status_code == 200


async def test_scopes_have_independent_budgets(limited_client: AsyncClient) -> None:
    for _ in range(3):
        await limited_client.post(TRANSLATE_URL, json=PAYLOAD)

    assert (await limited_client.get("/api/v1/languages")).status_code == 200


async def test_metadata_endpoints_use_the_default_limit(limited_client: AsyncClient) -> None:
    statuses = [(await limited_client.get("/api/v1/providers")).status_code for _ in range(4)]

    assert statuses == [200, 200, 200, 429]


async def test_health_probes_are_never_limited(limited_client: AsyncClient) -> None:
    statuses = {(await limited_client.get("/api/v1/health")).status_code for _ in range(10)}

    assert statuses == {200}
