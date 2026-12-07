"""HTTP error contract and the global exception handlers.

Every error leaves the API with the same JSON shape,
`{"error": {"code": ..., "message": ...}}`, so clients handle errors in one
place. Domain exceptions are mapped to HTTP here and nowhere else. Messages are
written for end users and never contain internal details or the user's text.
"""

import logging
from collections.abc import Callable, Coroutine, Mapping
from enum import StrEnum
from http import HTTPStatus
from typing import Any, Final

from fastapi import Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic import BaseModel
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.core.constants import LOGGER_NAME
from app.core.exceptions import (
    HistoryItemNotFoundError,
    LanguageNotDetectedError,
    ProviderNotFoundError,
    ProviderUnavailableError,
    TextTooLongError,
    TranslationError,
    UnsupportedLanguageError,
)
from app.core.rate_limit import RateLimitExceededError
from app.domain.models import MAX_TEXT_LENGTH

logger = logging.getLogger(LOGGER_NAME)

RETRY_AFTER_HEADER: Final = "Retry-After"


class ErrorCode(StrEnum):
    """Stable, machine-readable error codes (clients may switch on them)."""

    VALIDATION_ERROR = "validation_error"
    TEXT_TOO_LONG = "text_too_long"
    UNSUPPORTED_LANGUAGE = "unsupported_language"
    LANGUAGE_NOT_DETECTED = "language_not_detected"
    PROVIDER_NOT_FOUND = "provider_not_found"
    PROVIDER_UNAVAILABLE = "provider_unavailable"
    TRANSLATION_FAILED = "translation_failed"
    RATE_LIMITED = "rate_limited"
    HISTORY_ITEM_NOT_FOUND = "history_item_not_found"
    NOT_FOUND = "not_found"
    METHOD_NOT_ALLOWED = "method_not_allowed"
    HTTP_ERROR = "http_error"
    INTERNAL_ERROR = "internal_error"


class ErrorBody(BaseModel):
    """The `error` object of an error response."""

    code: ErrorCode
    message: str


class ErrorResponse(BaseModel):
    """Envelope shared by every error response."""

    error: ErrorBody


_MESSAGES: Final[Mapping[ErrorCode, str]] = {
    ErrorCode.VALIDATION_ERROR: "Some of the information sent isn't valid. Please check it and try again.",
    ErrorCode.TEXT_TOO_LONG: f"That text is too long. Please keep it under {MAX_TEXT_LENGTH:,} characters.",
    ErrorCode.UNSUPPORTED_LANGUAGE: "That language isn't supported yet. Please choose another one.",
    ErrorCode.LANGUAGE_NOT_DETECTED: "We couldn't tell which language this is. Please choose the source language.",
    ErrorCode.PROVIDER_NOT_FOUND: "That translation engine isn't available. Please choose another one.",
    ErrorCode.PROVIDER_UNAVAILABLE: "Translation is unavailable right now. Please try again in a moment.",
    ErrorCode.TRANSLATION_FAILED: "We couldn't translate that. Please try again.",
    ErrorCode.RATE_LIMITED: "You're going a bit fast. Please wait a moment and try again.",
    ErrorCode.HISTORY_ITEM_NOT_FOUND: "That translation is no longer in your history.",
    ErrorCode.NOT_FOUND: "We couldn't find what you were looking for.",
    ErrorCode.METHOD_NOT_ALLOWED: "This action isn't supported here.",
    ErrorCode.HTTP_ERROR: "The request couldn't be completed.",
    ErrorCode.INTERNAL_ERROR: "Something went wrong on our side. Please try again in a moment.",
}

# One place that decides how each domain failure looks over HTTP.
_DOMAIN_ERRORS: Final[Mapping[type[TranslationError], tuple[HTTPStatus, ErrorCode]]] = {
    TextTooLongError: (HTTPStatus.UNPROCESSABLE_CONTENT, ErrorCode.TEXT_TOO_LONG),
    UnsupportedLanguageError: (HTTPStatus.UNPROCESSABLE_CONTENT, ErrorCode.UNSUPPORTED_LANGUAGE),
    LanguageNotDetectedError: (HTTPStatus.UNPROCESSABLE_CONTENT, ErrorCode.LANGUAGE_NOT_DETECTED),
    ProviderNotFoundError: (HTTPStatus.UNPROCESSABLE_CONTENT, ErrorCode.PROVIDER_NOT_FOUND),
    ProviderUnavailableError: (HTTPStatus.SERVICE_UNAVAILABLE, ErrorCode.PROVIDER_UNAVAILABLE),
}
_FALLBACK_DOMAIN_ERROR: Final = (HTTPStatus.UNPROCESSABLE_CONTENT, ErrorCode.TRANSLATION_FAILED)

_STATUS_TO_CODE: Final[Mapping[int, ErrorCode]] = {
    HTTPStatus.NOT_FOUND: ErrorCode.NOT_FOUND,
    HTTPStatus.METHOD_NOT_ALLOWED: ErrorCode.METHOD_NOT_ALLOWED,
}

# Pydantic reports `too_long` when the limit wraps an already-validated type, and
# `string_too_long` on a plain `str`; both mean the same to the user.
_TOO_LONG_ERROR_TYPES: Final = frozenset({"too_long", "string_too_long"})
_TEXT_FIELD: Final = "text"


def error_response(
    status_code: int,
    code: ErrorCode,
    headers: Mapping[str, str] | None = None,
) -> JSONResponse:
    """Build an error response in the standard shape."""
    body = ErrorResponse(error=ErrorBody(code=code, message=_MESSAGES[code]))
    return JSONResponse(
        status_code=status_code,
        content=body.model_dump(mode="json"),
        headers=dict(headers) if headers else None,
    )


def internal_error_response() -> JSONResponse:
    """Build a generic 500 response that reveals nothing about the failure."""
    return error_response(HTTPStatus.INTERNAL_SERVER_ERROR, ErrorCode.INTERNAL_ERROR)


def error_responses(*statuses: HTTPStatus) -> dict[int | str, dict[str, Any]]:
    """Document error responses of a route in OpenAPI, all with the standard shape."""
    return {
        status.value: {"model": ErrorResponse, "description": status.phrase} for status in statuses
    }


async def _handle_translation_error(_: Request, exc: TranslationError) -> Response:
    """Map a domain failure to its HTTP status and user-facing message."""
    status, code = _DOMAIN_ERRORS.get(type(exc), _FALLBACK_DOMAIN_ERROR)
    # Domain error messages never contain the user's text, so they are safe to log.
    logger.warning("translation_failed", extra={"error_code": exc.code, "reason": str(exc)})
    return error_response(status, code)


async def _handle_history_item_not_found(_: Request, __: HistoryItemNotFoundError) -> Response:
    """Answer the same for "missing" and "someone else's", so entries cannot be probed."""
    return error_response(HTTPStatus.NOT_FOUND, ErrorCode.HISTORY_ITEM_NOT_FOUND)


async def _handle_rate_limited(_: Request, exc: RateLimitExceededError) -> Response:
    """Tell the client when it may try again."""
    headers = {RETRY_AFTER_HEADER: str(exc.retry_after_seconds)}
    return error_response(HTTPStatus.TOO_MANY_REQUESTS, ErrorCode.RATE_LIMITED, headers=headers)


async def _handle_http_exception(_: Request, exc: StarletteHTTPException) -> Response:
    """Map framework HTTP errors (404, 405, ...) to the standard shape."""
    code = _STATUS_TO_CODE.get(exc.status_code, ErrorCode.HTTP_ERROR)
    return error_response(exc.status_code, code, headers=exc.headers)


async def _handle_validation_error(_: Request, exc: RequestValidationError) -> Response:
    """Report invalid input without echoing it back (it may contain the user's text)."""
    errors = exc.errors()
    logger.info("request_validation_failed", extra={"error_count": len(errors)})
    text_too_long = any(
        error.get("type") in _TOO_LONG_ERROR_TYPES
        and tuple(error.get("loc", ()))[-1:] == (_TEXT_FIELD,)
        for error in errors
    )
    code = ErrorCode.TEXT_TOO_LONG if text_too_long else ErrorCode.VALIDATION_ERROR
    return error_response(HTTPStatus.UNPROCESSABLE_CONTENT, code)


type _Handler = Callable[[Request, Any], Coroutine[Any, Any, Response]]

EXCEPTION_HANDLERS: Final[dict[int | type[Exception], _Handler]] = {
    TranslationError: _handle_translation_error,
    RateLimitExceededError: _handle_rate_limited,
    HistoryItemNotFoundError: _handle_history_item_not_found,
    StarletteHTTPException: _handle_http_exception,
    RequestValidationError: _handle_validation_error,
}
