import asyncio

import pytest

from app.core.exceptions import ProviderUnavailableError
from app.core.readiness import ReadinessRegistry
from app.domain.models import ProviderStatus, TranslationRequest
from app.infrastructure.providers.nllb_local import NllbLocalProvider
from app.main import _start_warmups
from app.services.translation_service import TranslationService
from tests.fakes import FakeDetector, FakeNllbEngine, FakeProvider

REQUEST = TranslationRequest(text="Hello", source_lang="en", target_lang="fr")


async def test_service_skips_a_provider_that_is_still_loading() -> None:
    loading = FakeProvider("nllb", status=ProviderStatus.LOADING)
    ready = FakeProvider("mymemory")
    service = TranslationService([loading, ready], FakeDetector("en"))

    result = await service.translate(REQUEST)

    assert result.provider == "mymemory"
    assert loading.calls == []


async def test_service_reports_unavailable_when_no_provider_is_ready() -> None:
    service = TranslationService(
        [FakeProvider("nllb", status=ProviderStatus.LOADING)], FakeDetector("en")
    )

    with pytest.raises(ProviderUnavailableError, match="no capable provider is ready"):
        await service.translate(REQUEST)


def test_describe_providers_reports_live_status() -> None:
    nllb = FakeProvider("nllb", status=ProviderStatus.LOADING)
    service = TranslationService([nllb, FakeProvider("mymemory")], FakeDetector("en"))

    before = [(p.name, p.status) for p in service.describe_providers()]
    nllb.current_status = ProviderStatus.AVAILABLE
    after = [(p.name, p.status) for p in service.describe_providers()]

    assert before == [("nllb", ProviderStatus.LOADING), ("mymemory", ProviderStatus.AVAILABLE)]
    assert after[0] == ("nllb", ProviderStatus.AVAILABLE)


async def test_warmup_loads_in_background_and_drives_readiness() -> None:
    nllb = NllbLocalProvider(FakeNllbEngine())
    readiness = ReadinessRegistry()

    tasks = _start_warmups([nllb, FakeProvider("mymemory")], readiness)

    assert len(tasks) == 1  # only warmable providers are loaded
    assert readiness.evaluate().checks == {"nllb_model": False}
    await asyncio.gather(*tasks)
    assert readiness.evaluate().is_ready
    assert nllb.status() is ProviderStatus.AVAILABLE


async def test_readiness_does_not_wait_forever_on_a_failed_model() -> None:
    nllb = NllbLocalProvider(FakeNllbEngine(load_error=OSError("no space left")))
    readiness = ReadinessRegistry()

    await asyncio.gather(*_start_warmups([nllb], readiness))

    assert nllb.status() is ProviderStatus.UNAVAILABLE
    assert readiness.evaluate().is_ready  # instance still serves through fallbacks
