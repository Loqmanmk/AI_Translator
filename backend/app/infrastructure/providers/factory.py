"""Factory that builds translation providers by name from settings."""

import importlib.util
import logging
from collections.abc import Callable, Mapping, Sequence
from dataclasses import dataclass
from types import MappingProxyType
from typing import Final

import httpx

from app.core.config import Settings
from app.core.constants import LOGGER_NAME
from app.domain.interfaces import LanguageDetector, TranslationProvider
from app.infrastructure.providers.google import GoogleTranslateProvider
from app.infrastructure.providers.mymemory import MyMemoryProvider
from app.infrastructure.providers.nllb_local import NllbLocalProvider

logger = logging.getLogger(LOGGER_NAME)

# Packages the NLLB provider needs; absent in images built with WITH_NLLB=false.
NLLB_REQUIRED_MODULES: Final = ("torch", "transformers")


@dataclass(frozen=True, slots=True)
class ProviderContext:
    """Shared resources a provider may need (one HTTP pool, one detector, settings)."""

    settings: Settings
    http_client: httpx.AsyncClient
    detector: LanguageDetector


# A builder returns None when the provider is not configured in this deployment.
type ProviderBuilder = Callable[[ProviderContext], TranslationProvider | None]


class UnknownProviderError(ValueError):
    """TRANSLATION_PROVIDERS names a provider that does not exist (fails at startup)."""


def _build_mymemory(context: ProviderContext) -> TranslationProvider:
    return MyMemoryProvider(
        context.http_client,
        base_url=str(context.settings.mymemory_base_url),
        email=context.settings.mymemory_email,
    )


def _build_google(context: ProviderContext) -> TranslationProvider | None:
    if context.settings.google_api_key is None:
        return None
    return GoogleTranslateProvider(
        context.http_client,
        context.settings.google_api_key,
        base_url=str(context.settings.google_base_url),
    )


def _build_nllb(context: ProviderContext) -> TranslationProvider | None:
    if not all(importlib.util.find_spec(module) for module in NLLB_REQUIRED_MODULES):
        return None
    # Imported only when NLLB is installed and configured (it pulls in PyTorch).
    from app.infrastructure.providers.nllb_engine import TransformersNllbEngine  # noqa: PLC0415

    settings = context.settings
    engine = TransformersNllbEngine(
        settings.nllb_model_name, settings.nllb_model_revision, settings.nllb_num_beams
    )
    return NllbLocalProvider(
        engine, context.detector, max_concurrency=settings.nllb_max_concurrency
    )


DEFAULT_BUILDERS: Final[Mapping[str, ProviderBuilder]] = MappingProxyType(
    {"nllb": _build_nllb, "google": _build_google, "mymemory": _build_mymemory}
)


class ProviderFactory:
    """Factory: turns provider names into configured provider objects.

    Adding a provider means writing its class and registering one builder here;
    the service and the API are not touched (Open/Closed).
    """

    def __init__(self, builders: Mapping[str, ProviderBuilder] = DEFAULT_BUILDERS) -> None:
        self._builders = builders

    def create(self, name: str, context: ProviderContext) -> TranslationProvider | None:
        """Build one provider, or None if it is not configured here."""
        builder = self._builders.get(name)
        if builder is None:
            known = ", ".join(sorted(self._builders))
            msg = f"Unknown provider '{name}' in TRANSLATION_PROVIDERS (known: {known})."
            raise UnknownProviderError(msg)
        return builder(context)

    def create_all(
        self, names: Sequence[str], context: ProviderContext
    ) -> list[TranslationProvider]:
        """Build the configured providers in order, skipping unconfigured ones."""
        providers: list[TranslationProvider] = []
        for name in names:
            provider = self.create(name, context)
            if provider is None:
                logger.info(
                    "provider_skipped", extra={"provider": name, "reason": "not configured"}
                )
            else:
                providers.append(provider)
        if not providers:
            msg = "None of the providers in TRANSLATION_PROVIDERS is configured."
            raise UnknownProviderError(msg)
        return providers
