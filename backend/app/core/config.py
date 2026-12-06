"""Typed application settings, read from environment variables (12-factor).

Settings are validated once at startup: a missing or invalid value stops the
process immediately instead of failing later on the first request.
"""

from enum import StrEnum
from functools import lru_cache
from typing import Annotated, Self

from pydantic import Field, field_validator, model_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict

WILDCARD_ORIGIN = "*"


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
