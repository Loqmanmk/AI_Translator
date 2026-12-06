"""HTTP error contract and global exception handlers.

Every error leaves the API with the same JSON shape,
`{"error": {"code": ..., "message": ...}}`, so clients handle errors in one
place. Messages are written for end users and never contain internal details.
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

logger = logging.getLogger(LOGGER_NAME)


class ErrorCode(StrEnum):
    """Stable, machine-readable error codes (clients may switch on them)."""

    VALIDATION_ERROR = "validation_error"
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


_DEFAULT_MESSAGES: Final[Mapping[ErrorCode, str]] = {
    ErrorCode.VALIDATION_ERROR: "Some of the information sent isn't valid. Please check it and try again.",
    ErrorCode.NOT_FOUND: "We couldn't find what you were looking for.",
    ErrorCode.METHOD_NOT_ALLOWED: "This action isn't supported here.",
    ErrorCode.HTTP_ERROR: "The request couldn't be completed.",
    ErrorCode.INTERNAL_ERROR: "Something went wrong on our side. Please try again in a moment.",
}

_STATUS_TO_CODE: Final[Mapping[int, ErrorCode]] = {
    HTTPStatus.NOT_FOUND: ErrorCode.NOT_FOUND,
    HTTPStatus.METHOD_NOT_ALLOWED: ErrorCode.METHOD_NOT_ALLOWED,
}


def error_response(
    status_code: int,
    code: ErrorCode,
    headers: Mapping[str, str] | None = None,
) -> JSONResponse:
    """Build an error response in the standard shape."""
    body = ErrorResponse(error=ErrorBody(code=code, message=_DEFAULT_MESSAGES[code]))
    return JSONResponse(
        status_code=status_code,
        content=body.model_dump(mode="json"),
        headers=dict(headers) if headers else None,
    )


def internal_error_response() -> JSONResponse:
    """Build a generic 500 response that reveals nothing about the failure."""
    return error_response(HTTPStatus.INTERNAL_SERVER_ERROR, ErrorCode.INTERNAL_ERROR)


async def _handle_http_exception(_: Request, exc: StarletteHTTPException) -> Response:
    """Map framework HTTP errors (404, 405, ...) to the standard shape."""
    code = _STATUS_TO_CODE.get(exc.status_code, ErrorCode.HTTP_ERROR)
    return error_response(exc.status_code, code, headers=exc.headers)


async def _handle_validation_error(_: Request, exc: RequestValidationError) -> Response:
    """Report invalid input without echoing it back (it may contain user text)."""
    logger.info("request_validation_failed", extra={"error_count": len(exc.errors())})
    return error_response(HTTPStatus.UNPROCESSABLE_CONTENT, ErrorCode.VALIDATION_ERROR)


type _Handler = Callable[[Request, Any], Coroutine[Any, Any, Response]]

EXCEPTION_HANDLERS: Final[dict[int | type[Exception], _Handler]] = {
    StarletteHTTPException: _handle_http_exception,
    RequestValidationError: _handle_validation_error,
}
