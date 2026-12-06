"""Split text into size-limited chunks without losing its line structure.

Some providers cap the size of one request (MyMemory: 500 bytes). Text is split
per line, then at sentence ends, then at spaces, and only as a last resort
inside a word, so each chunk stays a meaningful unit to translate.
"""

import re
from collections.abc import Iterator, Sequence
from dataclasses import dataclass
from typing import Final

# Sentence ends: Latin . ! ? and the CJK full stop, exclamation and question marks
# (the full-width characters are intentional, hence the noqa).
_SENTENCE_BOUNDARY: Final = re.compile(r"(?<=[.!?。！？])\s+")  # noqa: RUF001
_WORD_SEPARATOR: Final = " "
_LINE_SEPARATOR: Final = "\n"
_ENCODING: Final = "utf-8"


@dataclass(frozen=True, slots=True)
class ChunkedText:
    """Chunks grouped by line; an empty line keeps its place with no chunks."""

    lines: tuple[tuple[str, ...], ...]

    def chunks(self) -> list[str]:
        """All chunks, in reading order."""
        return [chunk for line in self.lines for chunk in line]

    def rebuild(self, translated: Sequence[str]) -> str:
        """Reassemble translated chunks (same order as `chunks()`) into lines."""
        if len(translated) != len(self.chunks()):
            msg = "Expected one translation per chunk."
            raise ValueError(msg)
        pieces = iter(translated)
        rebuilt_lines = [_WORD_SEPARATOR.join(next(pieces) for _ in line) for line in self.lines]
        return _LINE_SEPARATOR.join(rebuilt_lines)


def chunk_text(text: str, max_bytes: int, *, one_sentence_per_chunk: bool = False) -> ChunkedText:
    """Split `text` into chunks of at most `max_bytes` UTF-8 bytes each.

    By default consecutive sentences are packed together (fewer requests for HTTP APIs).
    Sentence-level models such as NLLB need `one_sentence_per_chunk=True`: given several
    sentences at once, they can silently drop some of them.
    """
    if max_bytes < len("\U0010ffff".encode(_ENCODING)):
        msg = "max_bytes must fit at least one character of any script."
        raise ValueError(msg)
    if one_sentence_per_chunk:
        lines = tuple(
            tuple(
                chunk
                for sentence in _sentences(line)
                for chunk in _pack(_sentence_units(sentence, max_bytes), max_bytes)
            )
            for line in text.splitlines()
        )
    else:
        lines = tuple(
            tuple(_pack(_units(line, max_bytes), max_bytes)) for line in text.splitlines()
        )
    return ChunkedText(lines=lines)


def _size(text: str) -> int:
    return len(text.encode(_ENCODING))


def _sentences(line: str) -> Iterator[str]:
    """Yield the non-empty sentences of a line."""
    yield from (sentence for sentence in _SENTENCE_BOUNDARY.split(line.strip()) if sentence)


def _units(line: str, max_bytes: int) -> Iterator[str]:
    """Yield the units of every sentence of a line, in order."""
    for sentence in _sentences(line):
        yield from _sentence_units(sentence, max_bytes)


def _sentence_units(sentence: str, max_bytes: int) -> Iterator[str]:
    """Yield the sentence if it fits; otherwise its words (or characters) in order."""
    if _size(sentence) <= max_bytes:
        yield sentence
        return
    for word in sentence.split():
        if _size(word) <= max_bytes:
            yield word
        else:
            yield from _split_characters(word, max_bytes)


def _split_characters(word: str, max_bytes: int) -> Iterator[str]:
    """Cut an over-long word (or unspaced script) between characters, never inside one."""
    current = ""
    for char in word:
        if _size(current + char) > max_bytes:
            yield current
            current = ""
        current += char
    if current:
        yield current


def _pack(units: Iterator[str], max_bytes: int) -> Iterator[str]:
    """Greedily join consecutive units with spaces while they fit in one chunk."""
    current = ""
    for unit in units:
        candidate = f"{current}{_WORD_SEPARATOR}{unit}" if current else unit
        if _size(candidate) <= max_bytes:
            current = candidate
            continue
        yield current
        current = unit
    if current:
        yield current
