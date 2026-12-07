"""Domain models: the data that flows between the API, the service and the providers.

Models validate *shape* (types, formats). Business rules that depend on
configuration (maximum length, which languages are offered) live in the service.
"""

from datetime import datetime
from enum import StrEnum
from typing import Annotated, Final
from uuid import UUID

from pydantic import (
    AfterValidator,
    BaseModel,
    ConfigDict,
    Field,
    StringConstraints,
)

from app.domain.languages import normalize_language_code

MAX_TEXT_LENGTH: Final = 5000
# Rejects anything that is not shaped like a language tag before it reaches a provider.
LANGUAGE_CODE_PATTERN: Final = r"^[A-Za-z]{2,3}(-[A-Za-z]{2,4})?$"
PROVIDER_NAME_PATTERN: Final = r"^[a-z][a-z0-9_-]{1,31}$"

type LanguageCode = Annotated[
    str,
    StringConstraints(pattern=LANGUAGE_CODE_PATTERN),
    AfterValidator(normalize_language_code),
]
type ProviderName = Annotated[str, StringConstraints(pattern=PROVIDER_NAME_PATTERN)]


def _reject_blank_text(value: str) -> str:
    """Whitespace-only text has nothing to translate."""
    if not value.strip():
        msg = "Text must contain at least one visible character."
        raise ValueError(msg)
    return value


# Shared by the domain model and the API schema so both reject the same input.
type VisibleText = Annotated[str, Field(min_length=1), AfterValidator(_reject_blank_text)]


class TranslationRequest(BaseModel):
    """What the user wants translated. `source_lang=None` means auto-detect."""

    model_config = ConfigDict(frozen=True, extra="forbid")

    text: VisibleText
    source_lang: LanguageCode | None = None
    target_lang: LanguageCode
    provider: ProviderName | None = None


class TranslationResult(BaseModel):
    """A translation, plus what the user needs to understand it."""

    model_config = ConfigDict(frozen=True)

    translated_text: str
    detected_source_lang: str | None = None
    provider: str
    latency_ms: Annotated[int, Field(ge=0)]


class ProviderStatus(StrEnum):
    """Whether a provider can take requests right now."""

    AVAILABLE = "available"
    LOADING = "loading"  # e.g. a local model is still downloading or loading
    UNAVAILABLE = "unavailable"  # e.g. the model failed to load


class ProviderInfo(BaseModel):
    """A configured provider, as shown to users choosing one."""

    model_config = ConfigDict(frozen=True)

    name: str
    status: ProviderStatus
    is_default: bool


# The spec keeps the last 50 translations (per browser, see docs/adr/0007).
HISTORY_MAX_ITEMS: Final = 50


class NewHistoryEntry(BaseModel):
    """A completed translation to remember (what the repository stores)."""

    model_config = ConfigDict(frozen=True)

    client_id: UUID
    text: str
    translated_text: str
    source_lang: str | None
    detected_source_lang: str | None
    target_lang: str
    provider: str


class HistoryItem(NewHistoryEntry):
    """A stored translation, as listed to its owner."""

    id: int
    created_at: datetime
