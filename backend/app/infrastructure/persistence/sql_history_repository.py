"""SQL implementation of the history repository."""

from datetime import UTC
from uuid import UUID

from sqlalchemy.ext.asyncio import async_sessionmaker
from sqlmodel import col, select
from sqlmodel.ext.asyncio.session import AsyncSession

from app.domain.models import HistoryItem, NewHistoryEntry
from app.infrastructure.persistence.tables import HistoryRow


class SqlHistoryRepository:
    """Repository pattern: the service sees `HistoryRepository`, never SQL or sessions.

    Every query is filtered by `client_id`, so one browser can never read or delete
    another browser's entries. Ids are monotonic, so "newest first" is "highest id first".
    """

    def __init__(self, sessions: async_sessionmaker[AsyncSession]) -> None:
        self._sessions = sessions

    async def add(self, entry: NewHistoryEntry) -> HistoryItem:
        """Insert a row and return it with its generated id and timestamp."""
        row = HistoryRow(**entry.model_dump())
        async with self._sessions() as session:
            session.add(row)
            await session.commit()
            await session.refresh(row)
        return _to_item(row)

    async def list_recent(self, client_id: UUID, limit: int) -> list[HistoryItem]:
        """Return the client's newest entries first."""
        statement = (
            select(HistoryRow)
            .where(HistoryRow.client_id == client_id)
            .order_by(col(HistoryRow.id).desc())
            .limit(limit)
        )
        async with self._sessions() as session:
            rows = (await session.exec(statement)).all()
        return [_to_item(row) for row in rows]

    async def delete(self, client_id: UUID, item_id: int) -> bool:
        """Delete the entry only if it belongs to the client."""
        async with self._sessions() as session:
            row = await session.get(HistoryRow, item_id)
            if row is None or row.client_id != client_id:
                return False
            await session.delete(row)
            await session.commit()
        return True

    async def prune(self, client_id: UUID, keep: int) -> int:
        """Delete everything but the client's `keep` newest entries."""
        statement = (
            select(HistoryRow)
            .where(HistoryRow.client_id == client_id)
            .order_by(col(HistoryRow.id).desc())
            .offset(keep)
        )
        async with self._sessions() as session:
            stale = (await session.exec(statement)).all()
            for row in stale:
                await session.delete(row)
            await session.commit()
        return len(stale)


def _to_item(row: HistoryRow) -> HistoryItem:
    # SQLite stores datetimes without a time zone; they are always written in UTC.
    created_at = (
        row.created_at.replace(tzinfo=UTC) if row.created_at.tzinfo is None else row.created_at
    )
    return HistoryItem.model_validate(row.model_dump() | {"created_at": created_at})
