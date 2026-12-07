"""History use cases: remember translations per browser, list them, delete them."""

from uuid import UUID

from app.core.exceptions import HistoryItemNotFoundError
from app.domain.interfaces import HistoryRepository
from app.domain.models import (
    HISTORY_MAX_ITEMS,
    HistoryItem,
    NewHistoryEntry,
    TranslationRequest,
    TranslationResult,
)


class HistoryService:
    """Keeps each browser's most recent translations (at most `max_items`).

    Depends only on the `HistoryRepository` port, so it is tested without a database
    server and the storage can change without touching this class.
    """

    def __init__(
        self, repository: HistoryRepository, *, max_items: int = HISTORY_MAX_ITEMS
    ) -> None:
        self._repository = repository
        self._max_items = max_items

    async def record(
        self, client_id: UUID, request: TranslationRequest, result: TranslationResult
    ) -> HistoryItem:
        """Remember a finished translation and forget the client's oldest ones beyond the limit."""
        item = await self._repository.add(
            NewHistoryEntry(
                client_id=client_id,
                text=request.text,
                translated_text=result.translated_text,
                source_lang=request.source_lang,
                detected_source_lang=result.detected_source_lang,
                target_lang=request.target_lang,
                provider=result.provider,
            )
        )
        await self._repository.prune(client_id, self._max_items)
        return item

    async def recent(self, client_id: UUID, limit: int = HISTORY_MAX_ITEMS) -> list[HistoryItem]:
        """Return the client's newest entries first (never more than the limit kept)."""
        return await self._repository.list_recent(client_id, min(limit, self._max_items))

    async def delete(self, client_id: UUID, item_id: int) -> None:
        """Delete one of the client's entries."""
        if not await self._repository.delete(client_id, item_id):
            raise HistoryItemNotFoundError(item_id)
