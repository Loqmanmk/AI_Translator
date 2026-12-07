"""Database engine, sessions and schema creation (async SQLAlchemy with SQLModel)."""

from typing import Final

from sqlalchemy import event
from sqlalchemy.engine.interfaces import DBAPIConnection
from sqlalchemy.ext.asyncio import AsyncEngine, async_sessionmaker, create_async_engine
from sqlalchemy.pool import ConnectionPoolEntry, StaticPool
from sqlmodel import SQLModel
from sqlmodel.ext.asyncio.session import AsyncSession

# Importing the module registers its tables on SQLModel.metadata.
from app.infrastructure.persistence import tables as _tables  # noqa: F401

IN_MEMORY_MARKER: Final = ":memory:"
# How long SQLite waits for a lock held by another connection before failing.
SQLITE_BUSY_TIMEOUT_SECONDS: Final = 10


def create_engine(url: str) -> AsyncEngine:
    """Create the async engine for `url` (e.g. sqlite+aiosqlite:////data/translator.db)."""
    if IN_MEMORY_MARKER in url:
        # Each new connection to ":memory:" is a new, empty database: share one (tests).
        return create_async_engine(
            url, poolclass=StaticPool, connect_args={"check_same_thread": False}
        )
    engine = create_async_engine(url, connect_args={"timeout": SQLITE_BUSY_TIMEOUT_SECONDS})
    event.listen(engine.sync_engine, "connect", _enable_write_ahead_log)
    return engine


def _enable_write_ahead_log(
    dbapi_connection: DBAPIConnection, _connection_record: ConnectionPoolEntry
) -> None:
    """WAL lets reads continue while a write is in progress (concurrent requests)."""
    cursor = dbapi_connection.cursor()
    cursor.execute("PRAGMA journal_mode=WAL")
    cursor.close()


async def create_tables(engine: AsyncEngine) -> None:
    """Create missing tables at startup (no migrations needed yet; see docs/adr/0007)."""
    async with engine.begin() as connection:
        await connection.run_sync(SQLModel.metadata.create_all)


def create_session_factory(engine: AsyncEngine) -> async_sessionmaker[AsyncSession]:
    """Sessions that keep loaded objects usable after commit."""
    return async_sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)
