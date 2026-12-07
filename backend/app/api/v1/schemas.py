"""HTTP request and response schemas for API v1.

They are the public contract and are kept separate from the domain models, so
the domain can evolve without breaking clients (and vice versa).
"""

from datetime import datetime
from typing import Annotated, Self

from pydantic import BaseModel, ConfigDict, Field

from app.domain.languages import Language
from app.domain.models import (
    MAX_TEXT_LENGTH,
    HistoryItem,
    LanguageCode,
    ProviderInfo,
    ProviderName,
    ProviderStatus,
    TranslationRequest,
    TranslationResult,
    VisibleText,
)


class TranslateRequestBody(BaseModel):
    """Body of `POST /translate`."""

    model_config = ConfigDict(
        extra="forbid",
        json_schema_extra={
            "examples": [{"text": "Good morning!", "source_lang": None, "target_lang": "fr"}]
        },
    )

    text: Annotated[
        VisibleText,
        Field(max_length=MAX_TEXT_LENGTH, description="Text to translate (UTF-8)."),
    ]
    source_lang: LanguageCode | None = Field(
        default=None, description="Source language code; null means auto-detect."
    )
    target_lang: LanguageCode = Field(description="Target language code, e.g. `fr` or `zh-CN`.")
    provider: ProviderName | None = Field(
        default=None, description="Preferred provider; others are used as fallbacks."
    )

    def to_domain(self) -> TranslationRequest:
        """Convert to the domain request (already validated, so this cannot fail)."""
        return TranslationRequest(
            text=self.text,
            source_lang=self.source_lang,
            target_lang=self.target_lang,
            provider=self.provider,
        )


class TranslateResponse(BaseModel):
    """Body of a successful `POST /translate`."""

    translated_text: str
    detected_source_lang: str | None = Field(
        description="Set when the source language was auto-detected."
    )
    provider: str = Field(description="Provider that produced the translation.")
    latency_ms: int

    @classmethod
    def from_domain(cls, result: TranslationResult) -> Self:
        """Build the response from a domain result."""
        return cls.model_validate(result.model_dump())


class LanguageResponse(BaseModel):
    """A language the user can choose."""

    code: str
    name: str

    @classmethod
    def from_domain(cls, language: Language) -> Self:
        """Build the response from a domain language."""
        return cls(code=language.code, name=language.name)


class ProviderResponse(BaseModel):
    """A translation provider and whether it can be used right now."""

    name: str
    status: ProviderStatus
    is_default: bool

    @classmethod
    def from_domain(cls, info: ProviderInfo) -> Self:
        """Build the response from a domain provider description."""
        return cls(name=info.name, status=info.status, is_default=info.is_default)


class HistoryItemResponse(BaseModel):
    """A remembered translation (the browser's id is never echoed back)."""

    id: int
    created_at: datetime
    text: str
    translated_text: str
    source_lang: str | None = Field(description="Null when the source was auto-detected.")
    detected_source_lang: str | None
    target_lang: str
    provider: str

    @classmethod
    def from_domain(cls, item: HistoryItem) -> Self:
        """Build the response from a domain history item."""
        return cls.model_validate(item.model_dump(exclude={"client_id"}))
