"""Language detection backed by the `langdetect` library (Adapter)."""

from typing import Final

from langdetect import DetectorFactory, detect_langs
from langdetect.detector_factory import init_factory
from langdetect.lang_detect_exception import LangDetectException

from app.domain.languages import normalize_language_code

# Below this probability the guess is too unreliable to act on; the user is asked
# to pick the language instead of getting a wrong translation.
DEFAULT_MIN_CONFIDENCE: Final = 0.80
_DETERMINISTIC_SEED: Final = 0


class LangdetectDetector:
    """Detect the language of a text with `langdetect`.

    `langdetect` is randomised by default; a fixed seed makes the same text always
    produce the same answer, which keeps results (and cache keys) stable. Its
    language profiles are loaded eagerly because lazy loading is not thread-safe
    and detection runs in worker threads.
    """

    def __init__(self, *, min_confidence: float = DEFAULT_MIN_CONFIDENCE) -> None:
        DetectorFactory.seed = _DETERMINISTIC_SEED
        init_factory()
        self._min_confidence = min_confidence

    def detect(self, text: str) -> str | None:
        """Return the most likely language code, or None if unsure."""
        try:
            candidates = detect_langs(text)
        except LangDetectException:
            return None
        if not candidates or candidates[0].prob < self._min_confidence:
            return None
        return normalize_language_code(str(candidates[0].lang))
