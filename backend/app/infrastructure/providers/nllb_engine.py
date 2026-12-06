"""The NLLB model itself: loading and generation with Hugging Face transformers.

This is the only module that touches PyTorch. It is imported lazily (only when the
`nllb` provider is configured), so an image built without the `nllb` dependency
group still starts. All methods are blocking and CPU-heavy: call them from a
worker thread, never from the event loop.
"""

import threading
from collections.abc import Sequence
from typing import Any, Final

# Inputs longer than this many tokens are truncated; chunking keeps them shorter.
MAX_INPUT_TOKENS: Final = 400
MAX_NEW_TOKENS: Final = 512
# Exactly the files the model needs from the pinned revision; nothing else is fetched.
MODEL_FILES: Final = (
    "config.json",
    "generation_config.json",
    "pytorch_model.bin",
    "sentencepiece.bpe.model",
    "special_tokens_map.json",
    "tokenizer.json",
    "tokenizer_config.json",
)


class TransformersNllbEngine:
    """Seq2seq translation with an NLLB checkpoint (loaded once per process)."""

    def __init__(self, model_name: str, revision: str, num_beams: int) -> None:
        self._model_name = model_name
        self._revision = revision
        self._num_beams = num_beams
        self._tokenizer: Any = None
        self._model: Any = None
        # The tokenizer keeps the source language as state, so calls are serialised.
        self._lock = threading.Lock()

    def load(self) -> None:
        """Download the pinned files (first run only, into the HF cache volume) and load them.

        Loading from the local snapshot folder (not the Hub repo name) means transformers
        makes no Hub requests of its own. Given a repo name, it also fetches a safetensors
        conversion from an open Hub pull request in the background (2.5 GB, from a
        revision that is neither pinned nor reviewed). The `.bin` weights are loaded with
        torch's safe `weights_only` mode.
        """
        # Imported here so the app runs without PyTorch when NLLB is not configured.
        from huggingface_hub import snapshot_download  # noqa: PLC0415
        from transformers import AutoModelForSeq2SeqLM, AutoTokenizer  # noqa: PLC0415

        local_path = snapshot_download(
            self._model_name, revision=self._revision, allow_patterns=list(MODEL_FILES)
        )
        tokenizer = AutoTokenizer.from_pretrained(local_path, local_files_only=True)
        model = AutoModelForSeq2SeqLM.from_pretrained(
            local_path, local_files_only=True, use_safetensors=False
        )
        model.eval()
        self._tokenizer, self._model = tokenizer, model

    def translate_batch(self, texts: Sequence[str], source: str, target: str) -> list[str]:
        """Translate a batch of short texts between two NLLB language codes."""
        import torch  # noqa: PLC0415 (heavy, optional dependency)

        if self._model is None or self._tokenizer is None:
            msg = "The NLLB model is not loaded."
            raise RuntimeError(msg)
        with self._lock, torch.inference_mode():
            self._tokenizer.src_lang = source
            inputs = self._tokenizer(
                list(texts),
                return_tensors="pt",
                padding=True,
                truncation=True,
                max_length=MAX_INPUT_TOKENS,
            )
            output = self._model.generate(
                **inputs,
                forced_bos_token_id=self._tokenizer.convert_tokens_to_ids(target),
                num_beams=self._num_beams,
                max_new_tokens=MAX_NEW_TOKENS,
            )
            decoded: list[str] = self._tokenizer.batch_decode(output, skip_special_tokens=True)
        return decoded
