import logging

import pytest

from app.core.exceptions import ProviderUnavailableError, UnsupportedLanguageError
from app.domain.languages import SUPPORTED_LANGUAGE_CODES
from app.domain.models import ProviderStatus
from app.infrastructure.providers.nllb_languages import NLLB_LANGUAGE_CODES
from app.infrastructure.providers.nllb_local import NllbLocalProvider
from tests.fakes import FakeDetector, FakeNllbEngine


async def loaded_provider(
    engine: FakeNllbEngine | None = None, detector: FakeDetector | None = None, batch_size: int = 8
) -> tuple[NllbLocalProvider, FakeNllbEngine]:
    engine = engine or FakeNllbEngine()
    provider = NllbLocalProvider(engine, detector, batch_size=batch_size)
    await provider.load()
    return provider, engine


def test_every_catalogue_language_has_an_nllb_code() -> None:
    assert set(NLLB_LANGUAGE_CODES) == SUPPORTED_LANGUAGE_CODES


async def test_is_loading_until_the_model_is_loaded() -> None:
    provider = NllbLocalProvider(FakeNllbEngine())

    assert provider.status() is ProviderStatus.LOADING
    with pytest.raises(ProviderUnavailableError, match="loading"):
        await provider.translate("Hello", "en", "fr")

    await provider.load()

    assert provider.status() is ProviderStatus.AVAILABLE


async def test_failed_load_marks_provider_unavailable_without_raising(
    caplog: pytest.LogCaptureFixture,
) -> None:
    provider = NllbLocalProvider(FakeNllbEngine(load_error=OSError("disk full")))

    with caplog.at_level(logging.ERROR):
        await provider.load()

    assert provider.status() is ProviderStatus.UNAVAILABLE
    assert any(record.message == "model_load_failed" for record in caplog.records)


async def test_translates_with_nllb_language_codes() -> None:
    provider, engine = await loaded_provider()

    result = await provider.translate("Hello world.", "en", "zh-TW")

    assert result.translated_text == "<zho_Hant>Hello world."
    assert result.provider == "nllb"
    assert result.detected_source_lang is None
    assert engine.batches == [(["Hello world."], "eng_Latn", "zho_Hant")]


async def test_long_text_is_chunked_batched_and_reassembled() -> None:
    sentences = [f"Sentence number {i} is a fairly ordinary sentence." for i in range(30)]
    text = " ".join(sentences[:15]) + "\n\n" + " ".join(sentences[15:])
    provider, engine = await loaded_provider(batch_size=2)

    result = await provider.translate(text, "en", "fr")

    assert len(engine.batches) > 1
    assert all(len(batch) <= 2 for batch, _, _ in engine.batches)
    assert result.translated_text.count("\n\n") == 1
    assert result.translated_text.startswith("<fra_Latn>Sentence number 0")


async def test_detects_the_source_when_none_is_given() -> None:
    provider, engine = await loaded_provider(detector=FakeDetector("de"))

    result = await provider.translate("Guten Morgen", None, "en")

    assert result.detected_source_lang == "de"
    assert engine.batches[0][1] == "deu_Latn"


async def test_undetectable_source_is_rejected_so_the_service_can_fall_back() -> None:
    provider, _ = await loaded_provider(detector=FakeDetector(None))

    with pytest.raises(UnsupportedLanguageError):
        await provider.translate("???", None, "en")


async def test_unknown_language_is_rejected() -> None:
    provider, _ = await loaded_provider()

    with pytest.raises(UnsupportedLanguageError):
        await provider.translate("Hello", "en", "xx")


async def test_inference_errors_become_provider_unavailable() -> None:
    engine = FakeNllbEngine()
    engine.translate_error = RuntimeError("out of memory")
    provider, _ = await loaded_provider(engine)

    with pytest.raises(ProviderUnavailableError, match="inference failed"):
        await provider.translate("Hello", "en", "fr")


def test_supports_the_whole_catalogue() -> None:
    provider = NllbLocalProvider(FakeNllbEngine())

    assert {lang.code for lang in provider.supported_languages()} == SUPPORTED_LANGUAGE_CODES
    assert provider.name == "nllb"


async def test_each_sentence_is_translated_on_its_own() -> None:
    """Regression: NLLB silently dropped a sentence when given two at once."""
    provider, engine = await loaded_provider()

    result = await provider.translate(
        "Where is the nearest pharmacy? I left my medicine at home.", "en", "fr"
    )

    assert sorted(engine.batches[0][0]) == sorted(
        ["Where is the nearest pharmacy?", "I left my medicine at home."]
    )
    assert result.translated_text == (
        "<fra_Latn>Where is the nearest pharmacy? <fra_Latn>I left my medicine at home."
    )


async def test_batching_by_length_keeps_reading_order() -> None:
    provider, engine = await loaded_provider(batch_size=2)
    text = "This sentence is clearly the longest one here. Short. A medium sentence."

    result = await provider.translate(text, "en", "de")

    assert result.translated_text == (
        "<deu_Latn>This sentence is clearly the longest one here. "
        "<deu_Latn>Short. <deu_Latn>A medium sentence."
    )
    assert engine.batches[0][0] == ["Short.", "A medium sentence."]  # shortest first
