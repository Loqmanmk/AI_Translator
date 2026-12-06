from fastapi import FastAPI
from httpx import AsyncClient

from app.domain.languages import SUPPORTED_LANGUAGES
from app.services.translation_service import TranslationService
from tests.conftest import use_service
from tests.fakes import FakeDetector, FakeProvider, languages

URL = "/api/v1/languages"


async def test_lists_all_languages_sorted_by_name(client: AsyncClient) -> None:
    response = await client.get(URL)

    assert response.status_code == 200
    payload = response.json()
    assert payload == [{"code": lang.code, "name": lang.name} for lang in SUPPORTED_LANGUAGES]
    assert [item["name"] for item in payload] == sorted(item["name"] for item in payload)


async def test_filters_by_provider_with_catalogue_names(app: FastAPI, client: AsyncClient) -> None:
    limited = FakeProvider("limited", languages=languages("fr", "de", "xx"))
    use_service(app, TranslationService([FakeProvider("full"), limited], FakeDetector("en")))

    response = await client.get(URL, params={"provider": "limited"})

    assert response.json() == [{"code": "fr", "name": "French"}, {"code": "de", "name": "German"}]


async def test_all_languages_is_the_union_of_providers(app: FastAPI, client: AsyncClient) -> None:
    a = FakeProvider("a", languages=languages("en", "fr"))
    b = FakeProvider("b", languages=languages("fr", "ja"))
    use_service(app, TranslationService([a, b], FakeDetector("en")))

    codes = [item["code"] for item in (await client.get(URL)).json()]

    assert codes == ["en", "fr", "ja"]


async def test_unknown_provider_returns_422(client: AsyncClient) -> None:
    response = await client.get(URL, params={"provider": "nope"})

    assert response.status_code == 422
    assert response.json()["error"]["code"] == "provider_not_found"


async def test_malformed_provider_returns_validation_error(client: AsyncClient) -> None:
    response = await client.get(URL, params={"provider": "Bad Name!"})

    assert response.status_code == 422
    assert response.json()["error"]["code"] == "validation_error"
