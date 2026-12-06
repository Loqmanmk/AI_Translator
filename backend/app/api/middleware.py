"""HTTP middleware: request context, access logging, error safety net and security headers.

Both middlewares are pure ASGI (not `BaseHTTPMiddleware`) so they add almost no
overhead and do not interfere with streaming responses or background tasks.
"""

import logging
import re
import time
import uuid
from collections.abc import Mapping
from dataclasses import dataclass
from http import HTTPStatus
from typing import Final

from starlette.datastructures import Headers, MutableHeaders
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from app.api.errors import internal_error_response
from app.core.constants import DOCS_URL, LOGGER_NAME, REQUEST_ID_HEADER, REQUEST_ID_PATTERN
from app.core.logging import request_id_var

logger = logging.getLogger(LOGGER_NAME)

_REQUEST_ID_RE: Final = re.compile(REQUEST_ID_PATTERN)
_MS_PER_SECOND: Final = 1000


@dataclass(slots=True)
class _ResponseState:
    status_code: int = HTTPStatus.INTERNAL_SERVER_ERROR
    started: bool = False


def _resolve_request_id(candidate: str | None) -> str:
    """Reuse a well-formed id from an upstream proxy, otherwise create one."""
    if candidate and _REQUEST_ID_RE.fullmatch(candidate):
        return candidate
    return uuid.uuid4().hex


class RequestContextMiddleware:
    """Give every request an id, log one access line, and never leak a stack trace.

    The id is returned in the `X-Request-ID` header so a user-reported problem can
    be matched to the server logs. Unexpected exceptions are logged with the id and
    turned into a generic 500 response.
    """

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        """Handle one HTTP request; other ASGI events pass through untouched."""
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        request_id = _resolve_request_id(Headers(scope=scope).get(REQUEST_ID_HEADER))
        request_id_var.set(request_id)
        state = _ResponseState()
        started_at = time.perf_counter()

        async def send_with_request_id(message: Message) -> None:
            if message["type"] == "http.response.start":
                state.status_code, state.started = message["status"], True
                MutableHeaders(scope=message)[REQUEST_ID_HEADER] = request_id
            await send(message)

        try:
            await self.app(scope, receive, send_with_request_id)
        except Exception:
            logger.exception("unhandled_error")
            if state.started:
                raise
            await internal_error_response()(scope, receive, send_with_request_id)
        finally:
            _log_access(scope, state.status_code, started_at)


def _log_access(scope: Scope, status_code: int, started_at: float) -> None:
    """Log request metadata only: never bodies or query strings (they may hold user text)."""
    latency_ms = round((time.perf_counter() - started_at) * _MS_PER_SECOND)
    logger.info(
        "request_completed",
        extra={
            "method": scope["method"],
            "path": scope["path"],
            "status_code": status_code,
            "latency_ms": latency_ms,
        },
    )


_API_CSP: Final = "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"
# Swagger UI is served from a CDN and boots with an inline script.
_DOCS_CSP: Final = (
    "default-src 'self'; "
    "script-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net; "
    "style-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net; "
    "img-src 'self' data: https://fastapi.tiangolo.com; "
    "frame-ancestors 'none'; base-uri 'self'"
)
_COMMON_HEADERS: Final[Mapping[str, str]] = {
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
    "Cross-Origin-Opener-Policy": "same-origin",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
}
_HSTS_VALUE: Final = "max-age=63072000; includeSubDomains"


class SecurityHeadersMiddleware:
    """Add defensive HTTP headers to every response.

    HSTS is only sent in production, where the API is served over HTTPS; sending
    it from a local HTTP server would have no effect.
    """

    def __init__(self, app: ASGIApp, *, hsts: bool) -> None:
        self.app = app
        self.hsts = hsts

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        """Handle one HTTP request; other ASGI events pass through untouched."""
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        extra_headers = self._headers_for(scope["path"])

        async def send_with_headers(message: Message) -> None:
            if message["type"] == "http.response.start":
                headers = MutableHeaders(scope=message)
                for name, value in extra_headers.items():
                    headers.setdefault(name, value)
            await send(message)

        await self.app(scope, receive, send_with_headers)

    def _headers_for(self, path: str) -> dict[str, str]:
        csp = _DOCS_CSP if path.startswith(DOCS_URL) else _API_CSP
        headers = {**_COMMON_HEADERS, "Content-Security-Policy": csp}
        if self.hsts:
            headers["Strict-Transport-Security"] = _HSTS_VALUE
        return headers
