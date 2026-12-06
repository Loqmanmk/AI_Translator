import pytest
from pydantic import ValidationError

from app.domain.languages import (
    SUPPORTED_LANGUAGE_CODES,
    SUPPORTED_LANGUAGES,
    is_supported_language,
    normalize_language_code,
)
from app.domain.models import TranslationRequest, TranslationResult


@pytest.mark.parametrize(
    ("raw", "expected"),
    [("EN", "en"), (" fr ", "fr"), ("zh-cn", "zh-CN"), ("ZH-tw", "zh-TW")],
)
def test_language_codes_are_normalised(raw: str, expected: str) -> None:
    assert normalize_language_code(raw) == expected


def test_request_normalises_language_codes() -> None:
    request = TranslationRequest(text="Hi", source_lang="EN", target_lang="zh-cn")

    assert request.source_lang == "en"
    assert request.target_lang == "zh-CN"


def test_source_language_is_optional_for_auto_detect() -> None:
    request = TranslationRequest(text="Hi", target_lang="fr")

    assert request.source_lang is None
    assert request.provider is None


@pytest.mark.parametrize("code", ["english", "e1", "", "en_US", "fr-"])
def test_malformed_language_codes_are_rejected(code: str) -> None:
    with pytest.raises(ValidationError):
        TranslationRequest(text="Hi", target_lang=code)


@pytest.mark.parametrize("text", ["", "   ", "\n\t "])
def test_blank_text_is_rejected(text: str) -> None:
    with pytest.raises(ValidationError):
        TranslationRequest(text=text, target_lang="fr")


@pytest.mark.parametrize("provider", ["My Provider", "UPPER", "x", "../etc"])
def test_malformed_provider_names_are_rejected(provider: str) -> None:
    with pytest.raises(ValidationError):
        TranslationRequest(text="Hi", target_lang="fr", provider=provider)


def test_unknown_fields_are_rejected() -> None:
    with pytest.raises(ValidationError):
        TranslationRequest.model_validate({"text": "Hi", "target_lang": "fr", "debug": True})


def test_result_rejects_negative_latency() -> None:
    with pytest.raises(ValidationError):
        TranslationResult(translated_text="x", provider="p", latency_ms=-1)


def test_catalogue_is_sorted_unique_and_normalised() -> None:
    names = [language.name for language in SUPPORTED_LANGUAGES]
    codes = [language.code for language in SUPPORTED_LANGUAGES]

    assert names == sorted(names)
    assert len(set(codes)) == len(codes)
    assert all(normalize_language_code(code) == code for code in codes)
    assert set(codes) == SUPPORTED_LANGUAGE_CODES


def test_is_supported_language() -> None:
    assert is_supported_language("en")
    assert is_supported_language("zh-CN")
    assert not is_supported_language("xx")
