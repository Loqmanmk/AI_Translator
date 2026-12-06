import pytest

from app.infrastructure.providers.chunking import ChunkedText, chunk_text


def sizes(chunked: ChunkedText) -> list[int]:
    return [len(chunk.encode("utf-8")) for chunk in chunked.chunks()]


def test_short_text_is_a_single_chunk() -> None:
    assert chunk_text("Hello world.", 500).chunks() == ["Hello world."]


def test_sentences_are_kept_whole_when_possible() -> None:
    chunked = chunk_text("First sentence here. Second one! Third?", 25)

    assert chunked.chunks() == ["First sentence here.", "Second one! Third?"]


def test_every_chunk_respects_the_byte_limit_and_no_word_is_lost() -> None:
    text = " ".join(f"Sentence number {i} is here." for i in range(200))

    chunked = chunk_text(text, 500)

    assert len(chunked.chunks()) > 1
    assert max(sizes(chunked)) <= 500
    assert " ".join(chunked.chunks()).split() == text.split()


def test_multibyte_text_is_measured_in_bytes_not_characters() -> None:
    text = " ".join(["élève"] * 200)  # 'é' and 'è' are 2 bytes each

    chunked = chunk_text(text, 100)

    assert max(sizes(chunked)) <= 100
    assert " ".join(chunked.chunks()) == text


def test_unspaced_scripts_are_split_between_characters() -> None:
    text = "我喜欢学习新的语言" * 30  # no spaces, 3 bytes per character

    chunked = chunk_text(text, 50)

    assert max(sizes(chunked)) <= 50
    assert "".join(chunked.chunks()) == text


def test_line_breaks_and_empty_lines_are_preserved() -> None:
    chunked = chunk_text("first line\n\nsecond line", 500)

    assert chunked.lines == (("first line",), (), ("second line",))
    assert chunked.rebuild(["PREMIÈRE", "SECONDE"]) == "PREMIÈRE\n\nSECONDE"


def test_rebuild_joins_chunks_of_one_line_with_spaces() -> None:
    chunked = chunk_text("One. Two.", 5)

    assert chunked.rebuild(["Un.", "Deux."]) == "Un. Deux."


def test_rebuild_requires_one_translation_per_chunk() -> None:
    with pytest.raises(ValueError, match="one translation per chunk"):
        chunk_text("One. Two.", 5).rebuild(["Un."])


def test_limit_must_fit_any_character() -> None:
    with pytest.raises(ValueError, match="at least one character"):
        chunk_text("text", 3)


def test_one_sentence_per_chunk_never_packs_sentences_together() -> None:
    chunked = chunk_text(
        "Where is the pharmacy? I left my medicine at home.", 500, one_sentence_per_chunk=True
    )

    assert chunked.chunks() == ["Where is the pharmacy?", "I left my medicine at home."]


def test_one_sentence_per_chunk_still_splits_overlong_sentences() -> None:
    long_sentence = " ".join(["word"] * 60) + "."
    chunked = chunk_text(f"Short one. {long_sentence}", 100, one_sentence_per_chunk=True)

    assert chunked.chunks()[0] == "Short one."
    assert len(chunked.chunks()) > 2
    assert max(sizes(chunked)) <= 100
