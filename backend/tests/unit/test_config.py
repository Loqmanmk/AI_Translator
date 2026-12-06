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


ORIGINS = ["http://a.test"]


def test_provider_and_rate_limit_defaults() -> None:
    settings = Settings(cors_origins=ORIGINS)

    assert str(settings.mymemory_base_url).startswith("https://api.mymemory.translated.net")
    assert settings.rate_limit_storage_uri == "async+memory://"
    assert settings.http_timeout_seconds > 0


def test_default_provider_order_prefers_the_local_model(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("TRANSLATION_PROVIDERS", raising=False)

    assert Settings(cors_origins=ORIGINS).translation_providers == ["nllb", "google", "mymemory"]


def test_provider_list_is_read_from_comma_separated_env(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("TRANSLATION_PROVIDERS", " mymemory , nllb ")

    assert Settings(cors_origins=ORIGINS).translation_providers == ["mymemory", "nllb"]


@pytest.mark.parametrize("providers", [["mymemory", "mymemory"], [], ["Not Valid"]])
def test_invalid_provider_lists_are_rejected(providers: list[str]) -> None:
    with pytest.raises(ValidationError):
        Settings(cors_origins=ORIGINS, translation_providers=providers)


def test_google_key_is_secret_and_empty_means_unset(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("GOOGLE_API_KEY", "")
    assert Settings(cors_origins=ORIGINS).google_api_key is None

    settings = Settings(cors_origins=ORIGINS, google_api_key="super-secret-value")  # type: ignore[arg-type]

    assert "super-secret-value" not in repr(settings)
    assert settings.google_api_key is not None
    assert settings.google_api_key.get_secret_value() == "super-secret-value"


@pytest.mark.parametrize("url", ["memcached://x", "http://cache", ""])
def test_unknown_cache_backends_are_rejected(url: str) -> None:
    with pytest.raises(ValidationError, match="CACHE_URL"):
        Settings(cors_origins=ORIGINS, cache_url=url)


@pytest.mark.parametrize("limit", ["30 per min", "lots", "/minute"])
def test_malformed_rate_limit_fails_fast(limit: str) -> None:
    with pytest.raises(ValidationError):
        Settings(cors_origins=ORIGINS, rate_limit_translate=limit)


def test_synchronous_rate_limit_storage_is_rejected() -> None:
    with pytest.raises(ValidationError, match="async"):
        Settings(cors_origins=ORIGINS, rate_limit_storage_uri="redis://cache:6379")


def test_empty_mymemory_email_means_not_configured(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("MYMEMORY_EMAIL", "")

    assert Settings(cors_origins=ORIGINS).mymemory_email is None


def test_invalid_mymemory_email_is_rejected() -> None:
    with pytest.raises(ValidationError):
        Settings(cors_origins=ORIGINS, mymemory_email="not-an-email")


@pytest.mark.parametrize("timeout", [0, -1, 61])
def test_out_of_range_timeout_is_rejected(timeout: float) -> None:
    with pytest.raises(ValidationError):
        Settings(cors_origins=ORIGINS, http_timeout_seconds=timeout)


def test_get_settings_is_cached(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("CORS_ORIGINS", "http://a.test")
    get_settings.cache_clear()

    try:
        assert get_settings() is get_settings()
    finally:
        get_settings.cache_clear()
