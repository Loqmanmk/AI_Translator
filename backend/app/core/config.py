"""Typed application settings, read from environment variables (12-factor).

Settings are validated once at startup: a missing or invalid value stops the
process immediately instead of failing later on the first request.
"""

from enum import StrEnum
from functools import lru_cache
from typing import Annotated, Final, Self

from limits import parse as parse_rate_limit
from pydantic import AfterValidator, Field, HttpUrl, field_validator, model_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict

WILDCARD_ORIGIN: Final = "*"
ASYNC_STORAGE_PREFIX: Final = "async+"
EMAIL_PATTERN: Final = r"^[^@\s]+@[^@\s]+\.[^@\s]+$"
MAX_HTTP_TIMEOUT_SECONDS: Final = 60


def _validate_rate_limit(value: str) -> str:
    """Fail at startup on a malformed limit such as `30 per min` (expected `30/minute`)."""
    parse_rate_limit(value)
    return value


def _validate_async_storage(value: str) -> str:
    """Require an async storage backend, because the rate limiter is async."""
    if not value.startswith(ASYNC_STORAGE_PREFIX):
        msg = f"RATE_LIMIT_STORAGE_URI must start with '{ASYNC_STORAGE_PREFIX}' (e.g. async+redis://...)."
        raise ValueError(msg)
    return value


type RateLimit = Annotated[str, AfterValidator(_validate_rate_limit)]


class Environment(StrEnum):
    """Deployment environment; production enables the strictest checks."""

    DEVELOPMENT = "development"
    TEST = "test"
    PRODUCTION = "production"


class LogLevel(StrEnum):
    """Allowed log levels (an allow-list, so typos fail at startup)."""

    DEBUG = "DEBUG"
    INFO = "INFO"
    WARNING = "WARNING"
    ERROR = "ERROR"


class Settings(BaseSettings):
    """All runtime configuration for the API.

    Frozen so that configuration cannot be mutated at runtime, which would make
    instances behave differently behind a load balancer.
    """

    model_config = SettingsConfigDict(extra="ignore", frozen=True)

    app_name: str = "AI Translator API"
    app_version: str = "0.1.0"
    app_env: Environment = Environment.DEVELOPMENT
    log_level: LogLevel = LogLevel.INFO
    cors_origins: Annotated[list[str], NoDecode] = Field(min_length=1)

    # Outbound HTTP (translation providers).
    http_timeout_seconds: float = Field(default=10.0, gt=0, le=MAX_HTTP_TIMEOUT_SECONDS)
    mymemory_base_url: HttpUrl = HttpUrl("https://api.mymemory.translated.net")
    # Optional contact address sent to MyMemory: raises its free quota 10x. Never logged.
    mymemory_email: Annotated[str, Field(pattern=EMAIL_PATTERN)] | None = None

    # Rate limiting, per client IP. Use async+redis://... to share counters across instances.
    rate_limit_translate: RateLimit = "30/minute"
    rate_limit_default: RateLimit = "120/minute"
    rate_limit_storage_uri: Annotated[str, AfterValidator(_validate_async_storage)] = (
        "async+memory://"
    )

    @field_validator("mymemory_email", mode="before")
    @classmethod
    def _empty_means_unset(cls, value: object) -> object:
        """`MYMEMORY_EMAIL=` in a .env file means "not configured"."""
        return None if value == "" else value

    @field_validator("cors_origins", mode="before")
    @classmethod
    def _split_comma_separated(cls, value: object) -> object:
        """Accept the human-friendly `a,b,c` format used in `.env` files."""
        if isinstance(value, str):
            return [origin.strip() for origin in value.split(",") if origin.strip()]
        return value

    @model_validator(mode="after")
    def _forbid_wildcard_cors_in_production(self) -> Self:
        """Reject `*` in production: it would let any website call the API from a browser."""
        if self.is_production and WILDCARD_ORIGIN in self.cors_origins:
            msg = "CORS_ORIGINS must list explicit origins in production ('*' is not allowed)."
            raise ValueError(msg)
        return self

    @property
    def is_production(self) -> bool:
        """Whether the app runs in production."""
        return self.app_env is Environment.PRODUCTION


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    """Load settings once per process; values come from the environment."""
    return Settings()
