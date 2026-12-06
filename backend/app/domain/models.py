"""Domain models: the data that flows between the API, the service and the providers.

Models validate *shape* (types, formats). Business rules that depend on
configuration (maximum length, which languages are offered) live in the service.
"""

from typing import Annotated, Final

from pydantic import (
    AfterValidator,
    BaseModel,
    ConfigDict,
    Field,
    StringConstraints,
    field_validator,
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


class TranslationRequest(BaseModel):
    """What the user wants translated. `source_lang=None` means auto-detect."""

    model_config = ConfigDict(frozen=True, extra="forbid")

    text: Annotated[str, Field(min_length=1)]
    source_lang: LanguageCode | None = None
    target_lang: LanguageCode
    provider: ProviderName | None = None

    @field_validator("text")
    @classmethod
    def _reject_blank_text(cls, value: str) -> str:
        """Whitespace-only text has nothing to translate."""
        if not value.strip():
            msg = "Text must contain at least one visible character."
            raise ValueError(msg)
        return value


class TranslationResult(BaseModel):
    """A translation, plus what the user needs to understand it."""

    model_config = ConfigDict(frozen=True)

    translated_text: str
    detected_source_lang: str | None = None
    provider: str
    latency_ms: Annotated[int, Field(ge=0)]
