# 7. Translation history: per-browser scope, SQLite, no migrations yet

- **Status:** Accepted
- **Date:** 2026-12-07

## Context

The spec asks for "the last 50 translations, stored in SQLite, with click to
restore and delete". The app has no user accounts. Stored literally, that would be
one history shared by everyone: on a hosted instance, any visitor would see other
visitors' translations, which may contain private text.

## Decision

- **Per-browser history, without accounts.** The browser generates a random UUID on
  first use (`crypto.randomUUID()`), keeps it in local storage and sends it as
  `X-Client-Id`. Every repository query is filtered by it. Deleting another
  browser's entry answers 404, exactly like a missing entry, so entries cannot be
  probed. The id is never returned by the API and is derived from nothing personal.
- **Last 50 per browser.** After each insert the oldest entries beyond 50 are pruned.
- **Recorded by a use case, not the router.** `TranslateAndRemember` translates, then
  records. Recording is best effort: a database failure is logged (error type only,
  because database messages can contain the stored text) and the user still gets the
  translation. Requests without a client id (other API clients) are not recorded.
- **Storage:** SQLModel tables on async SQLAlchemy with `aiosqlite`, so database I/O
  never blocks the event loop. File databases use WAL mode (reads continue during a
  write) and a busy timeout. The file lives in the `/data` volume.
- **Schema creation at startup** (`create_all`) instead of Alembic migrations: there is
  a single table and no deployed data to migrate yet. Introduce Alembic with the first
  change to an existing column.

## Consequences

- Clearing site data or using another browser starts an empty history; there is no
  sync between devices (that would need accounts).
- The UUID acts as a bearer secret for that browser's history; it is random (122 bits)
  and only sent to our own API over the same origin.
- SQLite is per instance: several API instances would each have their own history.
  Scaling out means pointing `DATABASE_URL` at a shared database (SQLAlchemy keeps the
  repository code unchanged; only the driver dependency and URL validation change).
- The stored texts are user data: keep the `/data` volume private and include it in
  any data-retention policy.
