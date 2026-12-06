import pytest
from pydantic import ValidationError

from app.core.config import Environment, Settings, get_settings


def test_cors_origins_are_parsed_from_comma_separated_env(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("CORS_ORIGINS", " http://a.test , http://b.test ,")

    settings = Settings()

    assert settings.cors_origins == ["http://a.test", "http://b.test"]


def test_missing_cors_origins_fails_fast(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("CORS_ORIGINS", raising=False)

    with pytest.raises(ValidationError, match="cors_origins"):
        Settings()


def test_wildcard_cors_is_rejected_in_production() -> None:
    with pytest.raises(ValidationError, match="explicit origins"):
        Settings(app_env=Environment.PRODUCTION, cors_origins=["*"])


def test_wildcard_cors_is_allowed_outside_production() -> None:
    settings = Settings(app_env=Environment.DEVELOPMENT, cors_origins=["*"])

    assert settings.cors_origins == ["*"]
    assert not settings.is_production


def test_invalid_log_level_is_rejected() -> None:
    with pytest.raises(ValidationError, match="log_level"):
        Settings(cors_origins=["http://a.test"], log_level="LOUD")  # type: ignore[arg-type]


def test_get_settings_is_cached(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("CORS_ORIGINS", "http://a.test")
    get_settings.cache_clear()

    try:
        assert get_settings() is get_settings()
    finally:
        get_settings.cache_clear()
