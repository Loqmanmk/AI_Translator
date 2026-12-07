from typing import Any

import pytest
from httpx import AsyncClient

from tests.conftest import ALLOWED_ORIGIN

ALICE = {"X-Client-Id": "6f1c9a4e-2b7d-4c1a-9e3f-0a1b2c3d4e5f"}
BOB = {"X-Client-Id": "0d9e8f7a-6b5c-4d3e-8f2a-1b0c9d8e7f6a"}
HISTORY = "/api/v1/history"


async def translate(client: AsyncClient, text: str, headers: dict[str, str] | None = None) -> Any:
    body = {"text": text, "source_lang": "en", "target_lang": "fr"}
    response = await client.post("/api/v1/translate", json=body, headers=headers or {})
    assert response.status_code == 200
    return response.json()


async def test_translations_appear_in_the_browsers_history(client: AsyncClient) -> None:
    await translate(client, "Good morning", ALICE)
    await translate(client, "Good night", ALICE)

    response = await client.get(HISTORY, headers=ALICE)

    assert response.status_code == 200
    items = response.json()
    assert [item["text"] for item in items] == ["Good night", "Good morning"]
    first = items[0]
    assert first["translated_text"] == "[primary:fr] Good night"
    assert (first["source_lang"], first["target_lang"], first["provider"]) == (
        "en",
        "fr",
        "primary",
    )
    assert "client_id" not in first
    assert first["created_at"].endswith(("Z", "+00:00"))


async def test_each_browser_only_sees_its_own_history(client: AsyncClient) -> None:
    await translate(client, "Alice's secret", ALICE)

    response = await client.get(HISTORY, headers=BOB)

    assert response.json() == []


async def test_translations_without_a_client_id_are_not_stored(client: AsyncClient) -> None:
    await translate(client, "Anonymous API call")

    assert (await client.get(HISTORY, headers=ALICE)).json() == []


async def test_delete_removes_the_entry(client: AsyncClient) -> None:
    await translate(client, "Delete me", ALICE)
    item_id = (await client.get(HISTORY, headers=ALICE)).json()[0]["id"]

    response = await client.delete(f"{HISTORY}/{item_id}", headers=ALICE)

    assert response.status_code == 204
    assert response.content == b""
    assert (await client.get(HISTORY, headers=ALICE)).json() == []
    again = await client.delete(f"{HISTORY}/{item_id}", headers=ALICE)
    assert again.status_code == 404
    assert again.json()["error"]["code"] == "history_item_not_found"


async def test_cannot_delete_another_browsers_entry(client: AsyncClient) -> None:
    await translate(client, "Alice's note", ALICE)
    item_id = (await client.get(HISTORY, headers=ALICE)).json()[0]["id"]

    response = await client.delete(f"{HISTORY}/{item_id}", headers=BOB)

    assert response.status_code == 404  # same answer as "missing": nothing to probe
    assert len((await client.get(HISTORY, headers=ALICE)).json()) == 1


async def test_limit_parameter(client: AsyncClient) -> None:
    for text in ["one", "two", "three"]:
        await translate(client, text, ALICE)

    response = await client.get(HISTORY, params={"limit": 1}, headers=ALICE)

    assert [item["text"] for item in response.json()] == ["three"]


@pytest.mark.parametrize(
    ("headers", "params"),
    [
        ({}, {}),  # no client id
        ({"X-Client-Id": "not-a-uuid"}, {}),
        (ALICE, {"limit": 0}),
        (ALICE, {"limit": 51}),
    ],
)
async def test_invalid_requests_are_rejected(
    client: AsyncClient, headers: dict[str, str], params: dict[str, int]
) -> None:
    response = await client.get(HISTORY, headers=headers, params=params)

    assert response.status_code == 422
    assert response.json()["error"]["code"] == "validation_error"


async def test_invalid_item_id_is_rejected(client: AsyncClient) -> None:
    response = await client.delete(f"{HISTORY}/0", headers=ALICE)

    assert response.status_code == 422


async def test_cors_allows_the_client_id_header(client: AsyncClient) -> None:
    response = await client.options(
        HISTORY,
        headers={
            "Origin": ALLOWED_ORIGIN,
            "Access-Control-Request-Method": "DELETE",
            "Access-Control-Request-Headers": "x-client-id",
        },
    )

    assert response.status_code == 200
    assert "x-client-id" in response.headers["Access-Control-Allow-Headers"].lower()


async def test_openapi_documents_history(client: AsyncClient) -> None:
    paths = (await client.get("/openapi.json")).json()["paths"]

    assert "get" in paths["/api/v1/history"]
    assert "404" in paths["/api/v1/history/{item_id}"]["delete"]["responses"]
