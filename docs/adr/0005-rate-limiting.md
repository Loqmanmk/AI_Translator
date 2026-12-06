# 5. Rate limiting with `limits` through a FastAPI dependency

- **Status:** Accepted
- **Date:** 2026-12-06

## Context

Public endpoints must be rate limited and answer `429` with a clear message
(security requirements). The free MyMemory quota is also shared by every user of
one server, so a single client must not be able to use it up. The API must stay
stateless so it can run as several instances.

`slowapi` is the usual choice for FastAPI. It applies limits with decorators bound
to one global limiter at import time, which makes per-app configuration (from
settings) and testing with different limits awkward.

## Decision

- Use **`limits`** (the engine behind `slowapi`) directly, wrapped in a small
  `RateLimiter` (`app/core/rate_limit.py`) with a **moving window** strategy,
  which avoids the double bursts fixed windows allow at their edges.
- Apply it as an ordinary **FastAPI dependency** per route, with two scopes:
  `translate` (30/minute by default) and `default` (120/minute) for metadata
  endpoints. Health and readiness probes are never limited.
- Storage is configured by `RATE_LIMIT_STORAGE_URI`: `async+memory://` for a single
  instance, `async+redis://...` to share counters across instances. Only async
  storage is accepted, validated at startup.
- Clients are identified by IP. In production, uvicorn trusts `X-Forwarded-For`
  from nginx (`FORWARDED_ALLOW_IPS`), and nginx **overwrites** that header with the
  real peer address, so a client cannot fake its IP to bypass the limit.
- Exceeding a limit returns `429` with code `rate_limited` and a `Retry-After` header.

## Consequences

- Limits are configured per environment through settings and tested with low values.
- With in-memory storage, each instance counts separately; Redis is needed for exact
  limits across several instances.
- Users behind one shared IP (an office NAT) share a budget; the defaults are generous
  enough for interactive use.
