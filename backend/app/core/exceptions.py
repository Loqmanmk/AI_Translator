"""Domain exception hierarchy.

Every expected failure is a `TranslationError` with a stable `code`, so the API
layer can map all of them to HTTP responses in one place. Messages are for logs
and must never contain the user's text.
"""

from typing import ClassVar


class TranslationError(Exception):
    """Base class for failures that can be explained to the user."""

    code: ClassVar[str] = "translation_error"


class ProviderUnavailableError(TranslationError):
    """A provider could not answer (network, timeout, quota, bad response).

    These failures are transient, so the service falls back to the next provider.
    """

    code: ClassVar[str] = "provider_unavailable"

    def __init__(self, provider: str, reason: str) -> None:
        super().__init__(f"Provider '{provider}' is unavailable: {reason}")
        self.provider = provider
        self.reason = reason


class ProviderNotFoundError(TranslationError):
    """The caller asked for a provider that is not configured."""

    code: ClassVar[str] = "provider_not_found"

    def __init__(self, provider: str) -> None:
        super().__init__(f"Provider '{provider}' is not available in this deployment")
        self.provider = provider


class UnsupportedLanguageError(TranslationError):
    """A language (or language pair) is not supported."""

    code: ClassVar[str] = "unsupported_language"

    def __init__(self, language: str, provider: str | None = None) -> None:
        where = f" by provider '{provider}'" if provider else ""
        super().__init__(f"Language '{language}' is not supported{where}")
        self.language = language
        self.provider = provider


class LanguageNotDetectedError(TranslationError):
    """Auto-detect could not identify the source language with enough confidence."""

    code: ClassVar[str] = "language_not_detected"

    def __init__(self) -> None:
        super().__init__("The source language could not be detected")


class TextTooLongError(TranslationError):
    """The text exceeds the maximum length accepted by the service."""

    code: ClassVar[str] = "text_too_long"

    def __init__(self, length: int, max_length: int) -> None:
        super().__init__(f"Text has {length} characters; the maximum is {max_length}")
        self.length = length
        self.max_length = max_length


class HistoryItemNotFoundError(Exception):
    """The history entry does not exist, or belongs to another browser.

    Both cases look the same to the caller, so nobody can probe for other
    browsers' entries.
    """

    def __init__(self, item_id: int) -> None:
        super().__init__(f"History item {item_id} not found")
        self.item_id = item_id
