import logging
from collections.abc import AsyncIterator
from uuid import UUID, uuid4

import pytest

from app.core.exceptions import HistoryItemNotFoundError
from app.domain.models import NewHistoryEntry, TranslationRequest, TranslationResult
from app.infrastructure.persistence.db import create_engine, create_session_factory, create_tables
from app.infrastructure.persistence.sql_history_repository import SqlHistoryRepository
from app.services.history_service import HistoryService
from app.services.translate_and_remember import TranslateAndRemember
from app.services.translation_service import TranslationService
from tests.fakes import FakeDetector, FakeProvider

ALICE = UUID("00000000-0000-4000-8000-00000000000a")
BOB = UUID("00000000-0000-4000-8000-00000000000b")


@pytest.fixture
async def repository() -> AsyncIterator[SqlHistoryRepository]:
    engine = create_engine("sqlite+aiosqlite:///:memory:")
    await create_tables(engine)
    yield SqlHistoryRepository(create_session_factory(engine))
    await engine.dispose()


def entry(client_id: UUID = ALICE, text: str = "Hello") -> NewHistoryEntry:
    return NewHistoryEntry(
        client_id=client_id,
        text=text,
        translated_text=f"[fr] {text}",
        source_lang="en",
        detected_source_lang=None,
        target_lang="fr",
        provider="mymemory",
    )


# ---------------------------------------------------------------- repository (in-memory SQLite)


async def test_add_returns_item_with_id_and_utc_timestamp(repository: SqlHistoryRepository) -> None:
    item = await repository.add(entry())

    assert item.id >= 1
    assert item.created_at.tzinfo is not None
    assert item.text == "Hello"


async def test_list_recent_is_newest_first_and_limited(repository: SqlHistoryRepository) -> None:
    for text in ["one", "two", "three"]:
        await repository.add(entry(text=text))

    items = await repository.list_recent(ALICE, limit=2)

    assert [item.text for item in items] == ["three", "two"]


async def test_clients_never_see_each_others_history(repository: SqlHistoryRepository) -> None:
    await repository.add(entry(ALICE, "alice's text"))
    await repository.add(entry(BOB, "bob's text"))

    assert [item.text for item in await repository.list_recent(ALICE, 50)] == ["alice's text"]
    assert [item.text for item in await repository.list_recent(BOB, 50)] == ["bob's text"]


async def test_delete_only_removes_the_owners_entry(repository: SqlHistoryRepository) -> None:
    item = await repository.add(entry(ALICE))

    assert await repository.delete(BOB, item.id) is False
    assert await repository.delete(ALICE, 9999) is False
    assert await repository.delete(ALICE, item.id) is True
    assert await repository.list_recent(ALICE, 50) == []


async def test_prune_keeps_only_the_newest(repository: SqlHistoryRepository) -> None:
    for text in ["a", "b", "c", "d"]:
        await repository.add(entry(text=text))
    await repository.add(entry(BOB, "bob"))

    deleted = await repository.prune(ALICE, keep=2)

    assert deleted == 2
    assert [item.text for item in await repository.list_recent(ALICE, 50)] == ["d", "c"]
    assert len(await repository.list_recent(BOB, 50)) == 1


# ---------------------------------------------------------------- service


async def test_record_stores_request_and_result(repository: SqlHistoryRepository) -> None:
    service = HistoryService(repository)
    request = TranslationRequest(text="Hola", target_lang="en")
    result = TranslationResult(
        translated_text="Hello", detected_source_lang="es", provider="nllb", latency_ms=5
    )

    item = await service.record(ALICE, request, result)

    assert (item.text, item.translated_text) == ("Hola", "Hello")
    assert item.source_lang is None  # the user chose auto-detect
    assert item.detected_source_lang == "es"
    assert (item.target_lang, item.provider) == ("en", "nllb")


async def test_record_keeps_at_most_max_items(repository: SqlHistoryRepository) -> None:
    service = HistoryService(repository, max_items=3)
    result = TranslationResult(translated_text="x", provider="p", latency_ms=1)
    for index in range(5):
        await service.record(ALICE, TranslationRequest(text=f"t{index}", target_lang="fr"), result)

    assert [item.text for item in await service.recent(ALICE)] == ["t4", "t3", "t2"]


async def test_recent_never_returns_more_than_the_limit(repository: SqlHistoryRepository) -> None:
    service = HistoryService(repository, max_items=2)
    for text in ["a", "b", "c"]:
        await repository.add(entry(text=text))

    assert len(await service.recent(ALICE, limit=50)) == 2


async def test_deleting_a_missing_entry_raises(repository: SqlHistoryRepository) -> None:
    with pytest.raises(HistoryItemNotFoundError):
        await HistoryService(repository).delete(ALICE, 42)


# ---------------------------------------------------------------- translate and remember


class BrokenHistory(HistoryService):
    def __init__(self) -> None:  # no repository needed
        pass

    async def record(self, *_: object, **__: object) -> None:  # type: ignore[override]
        msg = "INSERT failed for text 'my private note'"
        raise RuntimeError(msg)


def translations() -> TranslationService:
    return TranslationService([FakeProvider("p")], FakeDetector("en"))


async def test_translation_is_remembered_for_identified_clients(
    repository: SqlHistoryRepository,
) -> None:
    use_case = TranslateAndRemember(translations(), HistoryService(repository))
    request = TranslationRequest(text="Hello", source_lang="en", target_lang="fr")

    await use_case.translate(request, ALICE)
    await use_case.translate(request, None)  # anonymous API caller: nothing stored

    assert len(await repository.list_recent(ALICE, 50)) == 1


async def test_history_failure_never_breaks_translation(caplog: pytest.LogCaptureFixture) -> None:
    use_case = TranslateAndRemember(translations(), BrokenHistory())
    request = TranslationRequest(text="my private note", source_lang="en", target_lang="fr")

    with caplog.at_level(logging.WARNING):
        result = await use_case.translate(request, uuid4())

    assert result.translated_text == "[p:fr] my private note"
    assert [record.message for record in caplog.records] == ["history_record_failed"]
    assert all("private" not in str(vars(record)) for record in caplog.records)
