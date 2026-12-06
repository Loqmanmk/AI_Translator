from fastapi import FastAPI
from httpx import AsyncClient

from app.core.readiness import ReadinessRegistry


async def test_health_returns_ok(client: AsyncClient) -> None:
    response = await client.get("/api/v1/health")

    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


async def test_ready_returns_ready_when_all_checks_pass(client: AsyncClient) -> None:
    response = await client.get("/api/v1/ready")

    assert response.status_code == 200
    assert response.json() == {"status": "ready", "checks": {}}


async def test_ready_returns_503_when_a_check_fails(app: FastAPI, client: AsyncClient) -> None:
    registry: ReadinessRegistry = app.state.readiness
    registry.register("model", lambda: False)

    response = await client.get("/api/v1/ready")

    assert response.status_code == 503
    assert response.json() == {"status": "not_ready", "checks": {"model": False}}


async def test_openapi_docs_are_served(client: AsyncClient) -> None:
    response = await client.get("/openapi.json")

    assert response.status_code == 200
    assert "/api/v1/health" in response.json()["paths"]
