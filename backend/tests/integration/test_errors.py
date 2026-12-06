from typing import Annotated

from fastapi import FastAPI, Query
from httpx import ASGITransport, AsyncClient


async def test_unknown_route_returns_standard_error_shape(client: AsyncClient) -> None:
    response = await client.get("/api/v1/does-not-exist")

    assert response.status_code == 404
    body = response.json()
    assert body["error"]["code"] == "not_found"
    assert body["error"]["message"]


async def test_wrong_method_returns_405_with_allow_header(client: AsyncClient) -> None:
    response = await client.post("/api/v1/health")

    assert response.status_code == 405
    assert response.json()["error"]["code"] == "method_not_allowed"
    assert "GET" in response.headers["Allow"]


async def test_validation_error_uses_standard_shape_and_hides_input(app: FastAPI) -> None:
    @app.get("/echo")
    async def echo(limit: Annotated[int, Query(ge=1)]) -> int:
        return limit

    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://t") as client:
        response = await client.get("/echo", params={"limit": "my-private-text"})

    assert response.status_code == 422
    assert response.json()["error"]["code"] == "validation_error"
    assert "my-private-text" not in response.text
