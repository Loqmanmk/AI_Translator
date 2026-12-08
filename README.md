# AI Translator

Translate text between 43 languages in the browser: automatic language detection,
copy, listen (text-to-speech), and a private per-browser history. It works with **no
paid API key**: a local open-source model (Meta's NLLB-200) runs on your machine, and
the free MyMemory API is the fallback.

![Demo: translating, auto-detecting, restoring from history and switching to dark mode](docs/media/demo.gif)

| Light | Dark | Mobile |
|---|---|---|
| ![Light theme](docs/media/screenshot-light.png) | ![Dark theme](docs/media/screenshot-dark.png) | ![Mobile layout](docs/media/screenshot-mobile.png) |

![Conversation mode: one person speaks English, the other reads and hears it in French](docs/media/screenshot-conversation.png)

## Contents

- [Features](#features)
- [Quick start](#quick-start)
- [Architecture](#architecture)
- [Design patterns](#design-patterns-and-why)
- [API](#api)
- [How to add a new provider](#how-to-add-a-new-provider)
- [Configuration](#configuration)
- [Development](#development)
- [Security and privacy](#security-and-privacy)
- [Accessibility](#accessibility)
- [Deployment](#deployment)
- [Decisions (ADRs)](#decisions-adrs)

## Features

- **Translate** up to 5,000 characters between 43 languages, with **Auto-detect** (the
  detected language is shown), **Swap**, the **Translate** button or **Ctrl/⌘+Enter**.
- **Dictation**: speak instead of typing (the mic in the text box); words are added to
  what is already there.
- **Conversation mode**: two people face to face, each speaking their own language. The
  app hears one, translates, shows it on the other person's side and reads it aloud with
  karaoke, turn by turn. On a phone lying flat between them, the far half is turned upside
  down. Voice input works in Chrome, Edge and Safari; elsewhere each side can type instead.
  See [ADR 0009](docs/adr/0009-voice-input-and-conversation-mode.md).
- **Copy** (with a "Copied!" confirmation) and **Listen** with the browser's own voices:
  each word lights up as it is spoken, like karaoke subtitles.
- **Engines** with automatic fallback, and a picker to choose one:

  | Engine | Cost | Notes |
  |---|---|---|
  | **NLLB-200** (`facebook/nllb-200-distilled-600M`) | Free | Runs locally on CPU; text never leaves the server. Downloaded once (~2.5 GB), loaded in the background. |
  | **MyMemory** | Free | 5,000 characters/day per server IP (50,000 with `MYMEMORY_EMAIL`). |
  | **Google Cloud Translation** | Paid | Used only when `GOOGLE_API_KEY` is set. |

- **History**: the last 50 translations of *this browser*, shown as a departures list,
  with restore and delete.
- **A distinctive look**: a split-flap "departures board" instrument by day and a velvet
  cinema by night. New translations flip in on the tiles (Arabic and other joined
  scripts flip whole words, right to left); long results show as plain text, so nobody
  waits. See [ADR 0008](docs/adr/0008-visual-identity-departures-subtitles.md).
- **Every state designed**: empty, loading, slow, success, error with retry,
  offline; light and dark theme following the system, switchable; responsive from 375 px.

> **Licence notice:** the NLLB-200 weights are **CC-BY-NC-4.0 (non-commercial use
> only)**. For commercial use, remove `nllb` from `TRANSLATION_PROVIDERS` or build the
> backend with `WITH_NLLB=false`.

## Quick start

Requirements: **Docker Desktop** (Compose v2) and Git. Python, Node and every library
run inside containers; nothing is installed on your machine.

```bash
make up          # Linux / macOS
```

```powershell
.\tasks.ps1 up   # Windows PowerShell
```

The first run creates `.env` from `.env.example`, builds the images and starts:

| | URL |
|---|---|
| App | <http://localhost:5173> |
| API docs (OpenAPI) | <http://localhost:8000/docs> |
| Production stack (`make up-prod`) | <http://localhost:8080> |

The first start also downloads the NLLB model in the background (~2.5 GB, once).
MyMemory answers until it is ready; the engine picker shows "loading…" meanwhile.

> If PowerShell blocks the script, run it once with
> `powershell -ExecutionPolicy Bypass -File .\tasks.ps1 up`.

## Architecture

Clean, layered architecture: dependencies point inward only. The domain knows nothing
about HTTP, databases or any concrete provider.

```mermaid
flowchart LR
    subgraph Browser["Browser — React 19, TanStack Query, Zod"]
        UI["Translator UI<br/>history · engine picker"]
    end

    subgraph API["api — FastAPI routers, schemas, DI"]
        R["/translate · /languages · /providers<br/>/history · /health · /ready"]
    end

    subgraph Services["services — use cases"]
        TR["TranslateAndRemember"]
        TS["TranslationService<br/>(fallback chain)"]
        HS["HistoryService"]
    end

    subgraph Domain["domain — models + interfaces (Protocols)"]
        P(["TranslationProvider"])
        D(["LanguageDetector"])
        H(["HistoryRepository"])
        C(["Cache"])
    end

    subgraph Infra["infrastructure — adapters"]
        CP["CachedTranslationProvider"]
        N["NllbLocalProvider"]
        M["MyMemoryProvider"]
        G["GoogleTranslateProvider"]
        LD["LangdetectDetector"]
        SQL["SqlHistoryRepository<br/>(SQLite)"]
        MC["MemoryCache / RedisCache"]
    end

    UI -- "HTTP /api/v1<br/>X-Client-Id" --> R
    R --> TR
    TR --> TS
    TR --> HS
    TS --> P
    TS --> D
    HS --> H
    CP -. implements .-> P
    CP --> C
    CP --> N & M & G
    N & M & G -. implement .-> P
    LD -. implements .-> D
    SQL -. implements .-> H
    MC -. implements .-> C
```

A translation, step by step:

```mermaid
sequenceDiagram
    participant B as Browser
    participant A as API (router)
    participant U as TranslateAndRemember
    participant S as TranslationService
    participant P1 as NLLB (cached)
    participant P2 as MyMemory (cached)
    participant H as HistoryService

    B->>A: POST /api/v1/translate (text, source=null, target)
    A->>U: translate(request, client id)
    U->>S: translate(request)
    S->>S: validate · detect language (worker thread)
    S->>P1: translate(text, "en", "fr")
    alt NLLB still loading or failing
        S->>P2: fall back to the next provider
        P2-->>S: result
    else NLLB ready
        P1-->>S: result (or cache hit)
    end
    S-->>U: result + detected language
    U->>H: record (best effort, keeps last 50)
    U-->>A: result
    A-->>B: 200 {translated_text, detected_source_lang, provider, latency_ms}
```

### Project layout

```
backend/app/
├── api/              routers (v1/), schemas, DI wiring (deps.py), errors, middleware
├── services/         TranslationService, HistoryService, TranslateAndRemember
├── domain/           models, language catalogue, interfaces (Protocols)
├── infrastructure/
│   ├── providers/    nllb_local, nllb_engine, mymemory, google, cached, factory, chunking
│   ├── detection/    langdetect adapter
│   ├── cache/        memory and Redis caches
│   └── persistence/  SQLModel tables, engine, SqlHistoryRepository
└── core/             settings, logging, exceptions, rate limiting, readiness
frontend/src/
├── api/              typed client, Zod schemas, TanStack Query hooks
├── features/
│   ├── translate/    page, components, hooks (useTranslator, useTextToSpeech, ...)
│   └── history/      history panel, entries, actions
├── components/       UI kit (Button, Select, Toast, Skeleton, Icon, ...) and app parts
└── lib/              theme, browser id, storage, text and time helpers
docs/adr/             architecture decision records
scripts/media/        generates the README demo GIF and screenshots (Docker)
```

## Design patterns and why

| Pattern | Where | Why |
|---|---|---|
| **Strategy** | `TranslationProvider` with `NllbLocalProvider`, `MyMemoryProvider`, `GoogleTranslateProvider` | Engines are interchangeable; the service never depends on a concrete one. |
| **Adapter** | Each provider, `LangdetectDetector`, `SqlHistoryRepository` | Turns an external API, a model or a database into our domain types and errors (e.g. MyMemory reports errors inside HTTP 200 responses). |
| **Factory** | `ProviderFactory` | Builds providers by name from `TRANSLATION_PROVIDERS`; unconfigured ones (no Google key, no PyTorch) are skipped, unknown names fail at startup. |
| **Decorator** | `CachedTranslationProvider` | Adds caching to *any* provider without the provider knowing; same interface, so the service cannot tell the difference. |
| **Repository** | `HistoryRepository` → `SqlHistoryRepository` | The service sees "store / list / delete", never SQL or sessions; tested with in-memory SQLite. |
| **Chain of Responsibility** | `TranslationService` fallback | The requested provider first, then the others; a provider that is loading or failing is skipped. |
| **Singleton (through DI)** | NLLB model, HTTP client, cache, services | Created once in the FastAPI lifespan and injected; the model loads once, in the background. |

SOLID in practice: one job per class (**S**); new providers need no service changes (**O**);
every provider honours the same contract, including "only domain errors escape" (**L**);
small interfaces such as `WarmableProvider` apart from `TranslationProvider` (**I**);
services depend on Protocols, wired in `api/deps.py` (**D**).

## API

Base path `/api/v1`. Interactive documentation: <http://localhost:8000/docs>.
Every error has the same shape: `{"error": {"code": "...", "message": "..."}}`.

| Method | Path | Description |
|---|---|---|
| `POST` | `/translate` | Body `{text, source_lang \| null, target_lang, provider?}` → `{translated_text, detected_source_lang, provider, latency_ms}`. `source_lang: null` means auto-detect. With an `X-Client-Id` header the result is added to that browser's history. |
| `GET` | `/languages?provider=` | Supported languages `[{code, name}]`, for one provider or all. |
| `GET` | `/providers` | Providers in fallback order: `[{name, status, is_default}]`, status `available \| loading \| unavailable`. |
| `GET` | `/history?limit=50` | This browser's recent translations, newest first. Requires `X-Client-Id`. |
| `DELETE` | `/history/{id}` | Delete one of this browser's translations (`204`; `404` if missing or not theirs). |
| `GET` | `/health` | Liveness. |
| `GET` | `/ready` | Readiness: `503` until warm-up (the local model) has finished. |

Main error codes: `validation_error`, `text_too_long`, `unsupported_language`,
`language_not_detected`, `provider_not_found` (all 422), `history_item_not_found` (404),
`rate_limited` (429, with `Retry-After`), `provider_unavailable` (503).

## How to add a new provider

Adding an engine never touches the service, the API or the frontend (Open/Closed
principle). Example: a LibreTranslate server.

**1. Write the adapter** in `backend/app/infrastructure/providers/libretranslate.py`.
It implements the `TranslationProvider` Protocol and maps every failure to a domain error:

```python
class LibreTranslateProvider:
    """Strategy + Adapter over a LibreTranslate server."""

    def __init__(self, client: httpx.AsyncClient, base_url: str) -> None:
        self._client = client
        self._url = f"{base_url.rstrip('/')}/translate"

    @property
    def name(self) -> str:
        return "libretranslate"

    def supported_languages(self) -> Sequence[Language]:
        return SUPPORTED_LANGUAGES

    def status(self) -> ProviderStatus:
        return ProviderStatus.AVAILABLE

    async def translate(self, text: str, source: str | None, target: str) -> TranslationResult:
        started = time.perf_counter()
        body = {"q": text, "source": source or "auto", "target": target, "format": "text"}
        try:
            response = await self._client.post(self._url, json=body)
            response.raise_for_status()
            translated = response.json()["translatedText"]
        except httpx.HTTPError as exc:
            raise ProviderUnavailableError(self.name, type(exc).__name__) from exc
        return TranslationResult(
            translated_text=translated,
            provider=self.name,
            latency_ms=round((time.perf_counter() - started) * 1000),
        )
```

**2. Register a builder** in `infrastructure/providers/factory.py`:

```python
def _build_libretranslate(context: ProviderContext) -> TranslationProvider | None:
    url = context.settings.libretranslate_url  # new optional setting in core/config.py
    return LibreTranslateProvider(context.http_client, url) if url else None


DEFAULT_BUILDERS = MappingProxyType({
    "nllb": _build_nllb,
    "google": _build_google,
    "libretranslate": _build_libretranslate,
    "mymemory": _build_mymemory,
})
```

**3. Turn it on** with `TRANSLATION_PROVIDERS=nllb,libretranslate,mymemory`.

**4. Test it** with `httpx.MockTransport` like `tests/unit/test_mymemory_provider.py`:
success, timeouts, bad responses, and that the user's text never appears in errors.

The provider automatically gets caching, fallback, rate limiting, the engine picker
entry and `/providers` status.

## Configuration

All settings come from the environment (`.env`, see `.env.example`) and are validated
at startup: a wrong value stops the app with a clear message.

| Variable | Default | Description |
|---|---|---|
| `CORS_ORIGINS` | *(required)* | Allowed browser origins, comma-separated; `*` is rejected in production. |
| `APP_ENV` | `development` | `development`, `test` or `production` (production adds HSTS and stricter checks). |
| `LOG_LEVEL` | `INFO` | `DEBUG`, `INFO`, `WARNING`, `ERROR`. |
| `TRANSLATION_PROVIDERS` | `nllb,google,mymemory` | Providers in fallback order; unconfigured ones are skipped. |
| `GOOGLE_API_KEY` | *(empty)* | Enables Google Cloud Translation. Never logged. |
| `MYMEMORY_EMAIL` | *(empty)* | Raises MyMemory's free quota to 50,000 characters/day. |
| `NLLB_NUM_BEAMS` | `1` | Decoding beams; 1 (greedy) is ~1.6× faster on CPU. |
| `NLLB_MAX_CONCURRENCY` | `1` | Parallel model inferences (each already uses several cores). |
| `HTTP_TIMEOUT_SECONDS` | `10` | Timeout for external providers (max 60). |
| `RATE_LIMIT_TRANSLATE` / `RATE_LIMIT_DEFAULT` | `30/minute` / `120/minute` | Per client IP. |
| `RATE_LIMIT_STORAGE_URI` | `async+memory://` | `async+redis://...` to share limits across instances. |
| `CACHE_URL` | `memory://` | `redis://...` to share the translation cache. |
| `CACHE_TTL_SECONDS` / `CACHE_MAX_ENTRIES` | `86400` / `1000` | Cache lifetime and size. |
| `DATABASE_URL` | `sqlite+aiosqlite:////data/translator.db` | History database (in the `/data` volume). |

Build argument `WITH_NLLB=false` (production image) leaves out PyTorch and the model:
a ~260 MB image instead of ~1.9 GB, for small hosts.

## Development

Everything runs in containers. `make <task>` on Linux/macOS, `.\tasks.ps1 <task>` on Windows.

| Task | What it does |
|---|---|
| `up` / `down` / `logs` / `ps` | Dev stack with hot reload (FastAPI on :8000, Vite on :5173). |
| `test` | Backend (pytest, coverage) and frontend (Vitest + Testing Library) tests. |
| `lint` | Ruff, Black, mypy `--strict`, ESLint, `tsc`, Prettier. |
| `format` | Auto-format and auto-fix both apps. |
| `check` | Pre-commit hooks (in a container) plus frontend checks. |
| `audit` | `pip-audit` and `pnpm audit`. |
| `add-py pkg=…` / `add-js pkg=…` | Add a dependency inside the container and update the lockfile. |
| `shell-backend` / `shell-frontend` | A shell in the dev containers. |
| `up-prod` / `down-prod` | Production stack: multi-stage, non-root, read-only images behind Nginx on :8080. |
| `media` | Regenerate the README GIF and screenshots in a headless browser. |
| `clean` | Stop everything and **delete volumes** (dependencies, model, history). |

Quality gates: 236 backend tests (97% coverage; 100% on services and domain),
61 frontend tests (94% coverage), `mypy --strict`, TypeScript `strict`, no `any`.
GitHub Actions runs lint, type checks, tests, audits, pre-commit and the production
image builds on every push; Dependabot proposes weekly updates (patch-only for base images).

## Security and privacy

- **No secrets in code or images**; settings validated at startup; `.env` is git-ignored.
- **Input validation** on both sides (Pydantic and Zod): length limit, language allow-list,
  provider-name pattern. Every response is validated in the browser too.
- **Rate limiting** per IP (429 with `Retry-After`); Nginx overwrites `X-Forwarded-For` so
  the client IP cannot be spoofed.
- **Security headers** on API and frontend: strict CSP (no inline scripts, no `eval`),
  `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`; HSTS in production.
- **Errors never leak internals**: stack traces stay in the logs, tied to an `X-Request-ID`.
- **The user's text is never logged**: structured JSON logs carry metadata only; HTTP
  client loggers are quieted because provider URLs contain the text; cache keys are SHA-256
  hashes.
- **History is per browser** (anonymous random id); another browser's entries cannot be read
  or deleted, not even probed (same 404 as "missing").
- **Supply chain**: lockfiles with hashes, pinned base images and model revision, the model
  loaded only from its pinned files, `pip-audit` and `pnpm audit` in CI.
- **Containers**: non-root users, read-only filesystems, dropped capabilities, healthchecks.

## Accessibility

Designed for WCAG 2.2 AA: semantic landmarks and headings, real labels, visible focus
rings, full keyboard use (Ctrl/⌘+Enter), `aria-live` for results and toasts, distinct
accessible names for repeated buttons, colour contrast ≥ 4.9:1 in both themes (measured),
and no animations for users who prefer reduced motion. The flip tiles are decorative and
hidden from screen readers: the translation is always in the page as real text, with its
language and direction.

## Deployment

Not configured yet. The production images are ready (`make up-prod`). A small host can
use the backend image built with `WITH_NLLB=false` (MyMemory, plus Google with a key);
remember to set `CORS_ORIGINS` and keep the `/data` volume persistent for history.

## Decisions (ADRs)

| # | Decision |
|---|---|
| [0001](docs/adr/0001-record-architecture-decisions.md) | Record architecture decisions |
| [0002](docs/adr/0002-docker-only-development.md) | Docker-only development |
| [0003](docs/adr/0003-typescript-6-and-eslint-10.md) | TypeScript 6.0 and ESLint 10 |
| [0004](docs/adr/0004-strategy-pattern-for-providers.md) | Strategy pattern for providers, with fallback |
| [0005](docs/adr/0005-rate-limiting.md) | Rate limiting with `limits` |
| [0006](docs/adr/0006-local-model-factory-and-cache.md) | Local NLLB model, provider factory and cache |
| [0007](docs/adr/0007-history-storage-and-privacy.md) | History: per-browser scope, SQLite |
| [0008](docs/adr/0008-visual-identity-departures-subtitles.md) | Visual identity: Departures × Subtitles |
| [0009](docs/adr/0009-voice-input-and-conversation-mode.md) | Voice input and Conversation mode |
