from httpx import ASGITransport, AsyncClient

from app.core.config import Settings
from app.main import create_app


async def test_lists_providers_in_fallback_order_with_default(client: AsyncClient) -> None:
    response = await client.get("/api/v1/providers")

    assert response.status_code == 200
    assert response.json() == [
        {"name": "primary", "status": "available", "is_default": True},
        {"name": "backup", "status": "available", "is_default": False},
    ]


async def test_real_wiring_exposes_mymemory(settings: Settings) -> None:
    app = create_app(settings)  # no override: the real composition root
    transport = ASGITransport(app=app)
    async with (
        app.router.lifespan_context(app),
        AsyncClient(transport=transport, base_url="http://t") as client,
    ):
        response = await client.get("/api/v1/providers")

    assert response.json() == [{"name": "mymemory", "status": "available", "is_default": True}]
