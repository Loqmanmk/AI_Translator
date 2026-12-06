"""NLLB-200 running locally: free, private (text never leaves the server), no quota."""

import asyncio
import logging
import time
from collections.abc import Sequence
from typing import Final, Protocol

from app.core.constants import LOGGER_NAME
from app.core.exceptions import ProviderUnavailableError, UnsupportedLanguageError
from app.domain.interfaces import LanguageDetector
from app.domain.languages import SUPPORTED_LANGUAGES, Language
from app.domain.models import ProviderStatus, TranslationResult
from app.infrastructure.providers.chunking import chunk_text
from app.infrastructure.providers.nllb_languages import NLLB_LANGUAGE_CODES

logger = logging.getLogger(LOGGER_NAME)

NLLB_NAME: Final = "nllb"
# Exactly one sentence per chunk (NLLB can drop sentences when given several at once);
# longer sentences are split. Measured on CPU (1,380 chars, greedy): 200-byte chunks
# took 17 s vs 29 s with 400 bytes, because short sequences waste less work on padding.
MAX_CHUNK_BYTES: Final = 200
DEFAULT_BATCH_SIZE: Final = 8
_MS_PER_SECOND: Final = 1000


class NllbEngine(Protocol):
    """The model behind the provider (real: transformers; tests: a fake)."""

    def load(self) -> None:
        """Load the model (blocking)."""
        ...

    def translate_batch(self, texts: Sequence[str], source: str, target: str) -> list[str]:
        """Translate texts between two NLLB codes (blocking)."""
        ...


class NllbLocalProvider:
    """Strategy + Adapter over a local NLLB model.

    Singleton through DI: the factory creates one instance per process and the app
    loads its model once, in the background at startup (`load`). Until then the
    provider reports `loading` and the service falls back to another provider.
    Inference runs in worker threads, limited by a semaphore because each call
    already uses several CPU cores.
    """

    def __init__(
        self,
        engine: NllbEngine,
        detector: LanguageDetector | None = None,
        *,
        max_concurrency: int = 1,
        batch_size: int = DEFAULT_BATCH_SIZE,
    ) -> None:
        self._engine = engine
        self._detector = detector
        self._semaphore = asyncio.Semaphore(max_concurrency)
        self._batch_size = batch_size
        self._status = ProviderStatus.LOADING

    @property
    def name(self) -> str:
        """Provider identifier."""
        return NLLB_NAME

    def status(self) -> ProviderStatus:
        """Report `loading` until the model is in memory, `unavailable` if loading failed."""
        return self._status

    def supported_languages(self) -> Sequence[Language]:
        """Catalogue languages that NLLB knows."""
        return [lang for lang in SUPPORTED_LANGUAGES if lang.code in NLLB_LANGUAGE_CODES]

    async def load(self) -> None:
        """Load the model in a worker thread; never raises (the app keeps running)."""
        started = time.perf_counter()
        try:
            await asyncio.to_thread(self._engine.load)
        except Exception:
            logger.exception("model_load_failed", extra={"provider": self.name})
            self._status = ProviderStatus.UNAVAILABLE
            return
        self._status = ProviderStatus.AVAILABLE
        logger.info(
            "model_loaded",
            extra={"provider": self.name, "seconds": round(time.perf_counter() - started, 1)},
        )

    async def translate(self, text: str, source: str | None, target: str) -> TranslationResult:
        """Translate sentence chunks in batches, then reassemble them in order."""
        if self._status is not ProviderStatus.AVAILABLE:
            raise ProviderUnavailableError(self.name, f"model is {self._status.value}")
        started = time.perf_counter()
        resolved_source = source or await self._detect(text)
        chunked = chunk_text(text, MAX_CHUNK_BYTES, one_sentence_per_chunk=True)
        pair = (_nllb_code(resolved_source), _nllb_code(target))
        async with self._semaphore:
            try:
                pieces = await asyncio.to_thread(self._translate_chunks, chunked.chunks(), *pair)
            except Exception as exc:
                raise ProviderUnavailableError(self.name, "inference failed") from exc
        return TranslationResult(
            translated_text=chunked.rebuild(pieces),
            detected_source_lang=None if source else resolved_source,
            provider=self.name,
            latency_ms=round((time.perf_counter() - started) * _MS_PER_SECOND),
        )

    async def _detect(self, text: str) -> str:
        """NLLB needs a source language; use the injected detector when none is given."""
        detected = await asyncio.to_thread(self._detector.detect, text) if self._detector else None
        if detected is None:
            raise UnsupportedLanguageError("undetected", provider=self.name)
        return detected

    def _translate_chunks(self, chunks: Sequence[str], source: str, target: str) -> list[str]:
        """Run the model over the chunks in batches (blocking; worker thread only).

        Chunks are batched by length so each batch pads to a similar size (less wasted
        compute), then the translations are put back in reading order.
        """
        order = sorted(range(len(chunks)), key=lambda index: len(chunks[index]))
        translated = [""] * len(chunks)
        for start in range(0, len(order), self._batch_size):
            indexes = order[start : start + self._batch_size]
            outputs = self._engine.translate_batch([chunks[i] for i in indexes], source, target)
            for index, output in zip(indexes, outputs, strict=True):
                translated[index] = output
        return translated


def _nllb_code(code: str) -> str:
    try:
        return NLLB_LANGUAGE_CODES[code]
    except KeyError:
        raise UnsupportedLanguageError(code, provider=NLLB_NAME) from None
