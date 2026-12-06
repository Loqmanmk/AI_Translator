"""Structured JSON logging with a per-request correlation id.

JSON lines are easy to ship to any log platform and to query by field. The
request id is stored in a context variable so every log line written while
handling a request carries it without passing it around explicitly.
"""

import logging
import sys
from contextvars import ContextVar
from typing import Final

from pythonjsonlogger.core import RESERVED_ATTRS
from pythonjsonlogger.json import JsonFormatter

_LOG_FORMAT: Final = "%(asctime)s %(levelname)s %(name)s %(message)s"
_RENAMED_FIELDS: Final = {"asctime": "timestamp", "levelname": "level", "name": "logger"}
# Uvicorn attaches a terminal-coloured duplicate of each message; it is noise in JSON.
_EXCLUDED_FIELDS: Final = (*RESERVED_ATTRS, "color_message")
# Uvicorn's own access log is replaced by our middleware, which adds the request id
# and latency and never logs query strings (they may contain user text).
_SILENCED_LOGGERS: Final = ("uvicorn.access",)
_PROPAGATED_LOGGERS: Final = ("uvicorn", "uvicorn.error")
# HTTP client libraries log full request URLs at INFO level. Provider URLs carry the
# user's text as a query parameter, so only their warnings and errors are kept.
_URL_LOGGING_LOGGERS: Final = ("httpx", "httpcore")

request_id_var: ContextVar[str | None] = ContextVar("request_id", default=None)


class RequestIdFilter(logging.Filter):
    """Attach the current request id (if any) to every log record."""

    def filter(self, record: logging.LogRecord) -> bool:
        """Add `request_id` to the record; never drops a record."""
        record.request_id = request_id_var.get()
        return True


def configure_logging(level: str) -> None:
    """Route all application and server logs through one JSON handler on stdout."""
    handler = logging.StreamHandler(sys.stdout)
    handler.setFormatter(
        JsonFormatter(
            _LOG_FORMAT,
            rename_fields=_RENAMED_FIELDS,
            reserved_attrs=list(_EXCLUDED_FIELDS),
        )
    )
    handler.addFilter(RequestIdFilter())

    root = logging.getLogger()
    root.handlers = [handler]
    root.setLevel(level)

    for name in _PROPAGATED_LOGGERS:
        server_logger = logging.getLogger(name)
        server_logger.handlers = []
        server_logger.propagate = True
    for name in _SILENCED_LOGGERS:
        logging.getLogger(name).disabled = True
    for name in _URL_LOGGING_LOGGERS:
        logging.getLogger(name).setLevel(logging.WARNING)
