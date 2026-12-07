"""Database tables (SQLModel). Only the persistence layer knows about them."""

from datetime import UTC, datetime
from typing import Final
from uuid import UUID

from sqlalchemy import Index, Text
from sqlmodel import Field, SQLModel

LANGUAGE_CODE_MAX_LENGTH: Final = 16
PROVIDER_NAME_MAX_LENGTH: Final = 32


def _utc_now() -> datetime:
    return datetime.now(UTC)


class HistoryRow(SQLModel, table=True):
    """One remembered translation, owned by one browser (`client_id`)."""

    __tablename__ = "translation_history"
    # Every query filters on the owner and sorts by recency.
    __table_args__ = (Index("ix_translation_history_client_id_id", "client_id", "id"),)

    id: int | None = Field(default=None, primary_key=True)
    client_id: UUID = Field(nullable=False)
    created_at: datetime = Field(default_factory=_utc_now, nullable=False)
    text: str = Field(sa_type=Text, nullable=False)
    translated_text: str = Field(sa_type=Text, nullable=False)
    source_lang: str | None = Field(default=None, max_length=LANGUAGE_CODE_MAX_LENGTH)
    detected_source_lang: str | None = Field(default=None, max_length=LANGUAGE_CODE_MAX_LENGTH)
    target_lang: str = Field(max_length=LANGUAGE_CODE_MAX_LENGTH, nullable=False)
    provider: str = Field(max_length=PROVIDER_NAME_MAX_LENGTH, nullable=False)
