import logging

import pytest

from app.core.exceptions import (
    LanguageNotDetectedError,
    ProviderNotFoundError,
    ProviderUnavailableError,
    TextTooLongError,
    UnsupportedLanguageError,
)
from app.domain.models import TranslationRequest
from app.services.translation_service import PASSTHROUGH_PROVIDER, TranslationService
from tests.fakes import FakeDetector, FakeProvider, languages

TEXT = "Hello world"


def make_service(*providers: FakeProvider, detected: str | None = "en") -> TranslationService:
    return TranslationService(list(providers), FakeDetector(detected))


# ---------------------------------------------------------------- happy paths


async def test_translates_with_explicit_source_without_detecting() -> None:
    provider = FakeProvider("primary")
    detector = FakeDetector("de")
    service = TranslationService([provider], detector)

    result = await service.translate(
        TranslationRequest(text=TEXT, source_lang="en", target_lang="fr")
    )

    assert result.translated_text == "[primary:fr] Hello world"
    assert result.provider == "primary"
    assert result.detected_source_lang is None
    assert provider.calls == [(TEXT, "en", "fr")]
    assert detector.calls == 0


async def test_auto_detects_source_and_reports_it() -> None:
    provider = FakeProvider("primary")
    service = make_service(provider, detected="es")

    result = await service.translate(TranslationRequest(text="Hola mundo", target_lang="fr"))

    assert result.detected_source_lang == "es"
    assert provider.calls == [("Hola mundo", "es", "fr")]


async def test_same_language_returns_text_unchanged_without_calling_a_provider() -> None:
    provider = FakeProvider("primary")
    service = make_service(provider)

    result = await service.translate(
        TranslationRequest(text=TEXT, source_lang="en", target_lang="en")
    )

    assert result.translated_text == TEXT
    assert result.provider == PASSTHROUGH_PROVIDER
    assert provider.calls == []


async def test_detected_language_equal_to_target_is_passthrough() -> None:
    provider = FakeProvider("primary")
    service = make_service(provider, detected="fr")

    result = await service.translate(TranslationRequest(text="Bonjour", target_lang="fr"))

    assert result.translated_text == "Bonjour"
    assert result.detected_source_lang == "fr"
    assert provider.calls == []


async def test_preferred_provider_is_tried_first() -> None:
    first, second = FakeProvider("first"), FakeProvider("second")
    service = make_service(first, second)

    result = await service.translate(
        TranslationRequest(text=TEXT, source_lang="en", target_lang="fr", provider="second")
    )

    assert result.provider == "second"
    assert first.calls == []


def test_provider_names_keep_fallback_order() -> None:
    service = make_service(FakeProvider("b"), FakeProvider("a"))

    assert service.provider_names == ["b", "a"]


# ---------------------------------------------------------------- fallback


async def test_falls_back_to_next_provider_when_one_is_unavailable() -> None:
    failing = FakeProvider("failing", error=ProviderUnavailableError("failing", "timeout"))
    backup = FakeProvider("backup")
    service = make_service(failing, backup)

    result = await service.translate(
        TranslationRequest(text=TEXT, source_lang="en", target_lang="fr")
    )

    assert result.provider == "backup"
    assert len(failing.calls) == 1
    assert len(backup.calls) == 1


async def test_falls_back_when_a_provider_rejects_the_language() -> None:
    picky = FakeProvider("picky", error=UnsupportedLanguageError("en|fr", provider="picky"))
    backup = FakeProvider("backup")
    service = make_service(picky, backup)

    result = await service.translate(
        TranslationRequest(text=TEXT, source_lang="en", target_lang="fr")
    )

    assert result.provider == "backup"


async def test_raises_when_every_provider_fails() -> None:
    service = make_service(
        FakeProvider("a", error=ProviderUnavailableError("a", "down")),
        FakeProvider("b", error=ProviderUnavailableError("b", "quota")),
    )

    with pytest.raises(ProviderUnavailableError) as caught:
        await service.translate(TranslationRequest(text=TEXT, source_lang="en", target_lang="fr"))

    assert caught.value.provider == "b"


async def test_skips_providers_that_do_not_support_the_pair() -> None:
    limited = FakeProvider("limited", languages=languages("en", "de"))
    full = FakeProvider("full")
    service = make_service(limited, full)

    result = await service.translate(
        TranslationRequest(text=TEXT, source_lang="en", target_lang="fr", provider="limited")
    )

    assert result.provider == "full"
    assert limited.calls == []


async def test_fails_when_no_provider_supports_the_pair() -> None:
    service = make_service(FakeProvider("limited", languages=languages("en", "de")))

    with pytest.raises(UnsupportedLanguageError):
        await service.translate(TranslationRequest(text=TEXT, source_lang="en", target_lang="fr"))


async def test_fallback_log_never_contains_the_text(caplog: pytest.LogCaptureFixture) -> None:
    private_text = "my secret medical note"
    service = make_service(
        FakeProvider("a", error=ProviderUnavailableError("a", "down")), FakeProvider("b")
    )

    with caplog.at_level(logging.WARNING):
        await service.translate(
            TranslationRequest(text=private_text, source_lang="en", target_lang="fr")
        )

    assert caplog.records
    assert all(private_text not in str(vars(record)) for record in caplog.records)


# ---------------------------------------------------------------- validation


async def test_text_longer_than_limit_is_rejected() -> None:
    provider = FakeProvider()
    service = TranslationService([provider], FakeDetector("en"), max_text_length=5)

    with pytest.raises(TextTooLongError) as caught:
        await service.translate(TranslationRequest(text="123456", target_lang="fr"))

    assert caught.value.length == 6
    assert caught.value.max_length == 5
    assert provider.calls == []


@pytest.mark.parametrize(("source", "target"), [("en", "xx"), ("xx", "fr")])
async def test_languages_outside_catalogue_are_rejected(source: str, target: str) -> None:
    service = make_service(FakeProvider())

    with pytest.raises(UnsupportedLanguageError):
        await service.translate(
            TranslationRequest(text=TEXT, source_lang=source, target_lang=target)
        )


async def test_unknown_provider_is_rejected() -> None:
    service = make_service(FakeProvider("mymemory"))

    with pytest.raises(ProviderNotFoundError):
        await service.translate(TranslationRequest(text=TEXT, target_lang="fr", provider="nope"))


async def test_undetectable_language_is_reported() -> None:
    service = make_service(FakeProvider(), detected=None)

    with pytest.raises(LanguageNotDetectedError):
        await service.translate(TranslationRequest(text="???", target_lang="fr"))


async def test_detected_language_outside_catalogue_is_rejected() -> None:
    service = make_service(FakeProvider(), detected="af")

    with pytest.raises(UnsupportedLanguageError):
        await service.translate(TranslationRequest(text="Goeie more", target_lang="fr"))


def test_service_requires_at_least_one_provider() -> None:
    with pytest.raises(ValueError, match="at least one provider"):
        TranslationService([], FakeDetector("en"))
