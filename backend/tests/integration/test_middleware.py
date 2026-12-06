import json

import pytest
from fastapi import FastAPI
from httpx import ASGITransport, AsyncClient

from app.core.config import Environment, Settings
from app.main import create_app
from tests.conftest import ALLOWED_ORIGIN

HEALTH_URL = "/api/v1/health"


async def test_request_id_is_generated_when_missing(client: AsyncClient) -> None:
    response = await client.get(HEALTH_URL)

    assert len(response.headers["X-Request-ID"]) == 32


async def test_valid_incoming_request_id_is_reused(client: AsyncClient) -> None:
    response = await client.get(HEALTH_URL, headers={"X-Request-ID": "trace-abc-123"})

    assert response.headers["X-Request-ID"] == "trace-abc-123"


async def test_malformed_incoming_request_id_is_replaced(client: AsyncClient) -> None:
    response = await client.get(HEALTH_URL, headers={"X-Request-ID": "bad id\twith spaces"})

    assert response.headers["X-Request-ID"] != "bad id\twith spaces"


async def test_access_log_is_json_with_request_id(
    settings: Settings, capsys: pytest.CaptureFixture[str]
) -> None:
    # Built here, not in a fixture, so the log handler binds to the captured stdout.
    app = create_app(settings)
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://t") as client:
        await client.get(HEALTH_URL, headers={"X-Request-ID": "trace-log-0001"})

    records = [json.loads(line) for line in capsys.readouterr().out.splitlines() if line]
    access = [r for r in records if r["message"] == "request_completed"]
    assert access[-1]["request_id"] == "trace-log-0001"
    assert access[-1]["status_code"] == 200
    assert {"method", "path", "latency_ms", "timestamp", "level"} <= access[-1].keys()


async def test_security_headers_are_set(client: AsyncClient) -> None:
    response = await client.get(HEALTH_URL)

    assert response.headers["X-Content-Type-Options"] == "nosniff"
    assert response.headers["X-Frame-Options"] == "DENY"
    assert response.headers["Referrer-Policy"] == "no-referrer"
    assert "default-src 'none'" in response.headers["Content-Security-Policy"]
    assert "Strict-Transport-Security" not in response.headers


async def test_docs_get_a_csp_that_allows_swagger_ui(client: AsyncClient) -> None:
    response = await client.get("/docs")

    assert response.status_code == 200
    assert "cdn.jsdelivr.net" in response.headers["Content-Security-Policy"]


async def test_hsts_is_sent_in_production() -> None:
    app = create_app(Settings(app_env=Environment.PRODUCTION, cors_origins=[ALLOWED_ORIGIN]))
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://t") as client:
        response = await client.get(HEALTH_URL)

    assert "max-age=" in response.headers["Strict-Transport-Security"]


async def test_cors_allows_configured_origin(client: AsyncClient) -> None:
    response = await client.options(
        HEALTH_URL,
        headers={"Origin": ALLOWED_ORIGIN, "Access-Control-Request-Method": "GET"},
    )

    assert response.status_code == 200
    assert response.headers["Access-Control-Allow-Origin"] == ALLOWED_ORIGIN


async def test_cors_rejects_unknown_origin(client: AsyncClient) -> None:
    response = await client.get(HEALTH_URL, headers={"Origin": "http://evil.test"})

    assert "Access-Control-Allow-Origin" not in response.headers


async def test_unhandled_error_returns_generic_500_without_details(app: FastAPI) -> None:
    @app.get("/boom")
    async def boom() -> None:
        msg = "secret internal detail"
        raise RuntimeError(msg)

    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://t") as client:
        response = await client.get("/boom")

    assert response.status_code == 500
    assert response.json()["error"]["code"] == "internal_error"
    assert "secret" not in response.text
    assert "X-Request-ID" in response.headers
