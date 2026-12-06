import pytest

from app.infrastructure.detection.langdetect_detector import LangdetectDetector


@pytest.fixture(scope="module")
def detector() -> LangdetectDetector:
    return LangdetectDetector()


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        ("The weather is lovely today and we are going for a long walk in the park.", "en"),
        ("Le temps est magnifique aujourd'hui et nous allons nous promener au parc.", "fr"),
        ("Hoy hace muy buen tiempo y vamos a dar un largo paseo por el parque.", "es"),
        ("Heute ist das Wetter wunderschön und wir machen einen langen Spaziergang.", "de"),
    ],
)
def test_detects_common_languages(detector: LangdetectDetector, text: str, expected: str) -> None:
    assert detector.detect(text) == expected


def test_returns_canonical_codes_with_region(detector: LangdetectDetector) -> None:
    code = detector.detect("今天天气很好，我们一起去公园散步吧。我很喜欢这个城市。")  # noqa: RUF001

    assert code in {"zh-CN", "zh-TW"}


def test_detection_is_deterministic(detector: LangdetectDetector) -> None:
    text = "Ciao, come stai? Spero che tu stia bene."

    assert {detector.detect(text) for _ in range(5)} == {"it"}


def test_returns_none_when_text_has_no_language_features(detector: LangdetectDetector) -> None:
    assert detector.detect("12345 !!! ???") is None


def test_returns_none_below_confidence_threshold() -> None:
    impossible = LangdetectDetector(min_confidence=1.01)

    assert impossible.detect("The weather is lovely today in the park.") is None
