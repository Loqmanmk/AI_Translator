"""Application-wide constants.

Kept in one place so that values shared by several modules (headers, prefixes,
limits) cannot drift apart.
"""

from typing import Final

API_V1_PREFIX: Final = "/api/v1"
DOCS_URL: Final = "/docs"
REDOC_URL: Final = "/redoc"
OPENAPI_URL: Final = "/openapi.json"

REQUEST_ID_HEADER: Final = "X-Request-ID"
# Anonymous, random per-browser id that scopes translation history (docs/adr/0007).
CLIENT_ID_HEADER: Final = "X-Client-Id"
# Incoming request ids are only trusted if they are short and made of safe characters,
# so a client cannot inject arbitrary content into our logs.
REQUEST_ID_PATTERN: Final = r"^[A-Za-z0-9._-]{8,64}$"

LOGGER_NAME: Final = "app"

# CORS: only what the frontend actually uses.
CORS_ALLOWED_METHODS: Final = ("GET", "POST", "DELETE")
CORS_ALLOWED_HEADERS: Final = ("Content-Type", REQUEST_ID_HEADER, CLIENT_ID_HEADER)
CORS_MAX_AGE_SECONDS: Final = 600

# Outbound HTTP client (shared by all HTTP providers).
HTTP_MAX_CONNECTIONS: Final = 20
HTTP_MAX_KEEPALIVE_CONNECTIONS: Final = 10
# Generic product token; never includes anything that identifies the operator.
USER_AGENT_PRODUCT: Final = "ai-translator"
