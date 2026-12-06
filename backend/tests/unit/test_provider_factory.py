import importlib.util

import httpx
import pytest

from app.core.config import Settings
from app.domain.interfaces import WarmableProvider
from app.domain.models import ProviderStatus
from app.infrastructure.providers.factory import (
    ProviderContext,
    ProviderFactory,
    UnknownProviderError,
)
from app.infrastructure.providers.google import GoogleTranslateProvider
from app.infrastructure.providers.mymemory import MyMemoryProvider
from app.infrastructure.providers.nllb_local import NllbLocalProvider
from tests.fakes import FakeDetector, FakeProvider


def context(**settings: object) -> ProviderContext:
    return ProviderContext(
        settings=Settings(cors_origins=["http://a.test"], **settings),  # type: ignore[arg-type]
        http_client=httpx.AsyncClient(),
        detector=FakeDetector("en"),
    )


def test_builds_mymemory() -> None:
    assert isinstance(ProviderFactory().create("mymemory", context()), MyMemoryProvider)


def test_google_is_skipped_without_an_api_key() -> None:
    assert ProviderFactory().create("google", context()) is None


def test_google_is_built_when_a_key_is_configured() -> None:
    provider = ProviderFactory().create("google", context(google_api_key="test-key"))

    assert isinstance(provider, GoogleTranslateProvider)


def test_nllb_is_built_but_not_loaded() -> None:
    provider = ProviderFactory().create("nllb", context())

    assert isinstance(provider, NllbLocalProvider)
    assert isinstance(provider, WarmableProvider)
    assert provider.status() is ProviderStatus.LOADING


def test_nllb_is_skipped_when_pytorch_is_not_installed(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(importlib.util, "find_spec", lambda _name: None)

    assert ProviderFactory().create("nllb", context()) is None


def test_unknown_provider_fails_fast_with_the_known_names() -> None:
    with pytest.raises(UnknownProviderError, match="known: google, mymemory, nllb"):
        ProviderFactory().create("deepl", context())


def test_create_all_keeps_order_and_skips_unconfigured() -> None:
    providers = ProviderFactory().create_all(["google", "mymemory"], context())

    assert [provider.name for provider in providers] == ["mymemory"]


def test_create_all_fails_when_nothing_is_configured() -> None:
    with pytest.raises(UnknownProviderError, match="None of the providers"):
        ProviderFactory().create_all(["google"], context())


def test_new_providers_are_added_by_registering_a_builder() -> None:
    factory = ProviderFactory({"fake": lambda _context: FakeProvider("fake")})

    assert [p.name for p in factory.create_all(["fake"], context())] == ["fake"]
