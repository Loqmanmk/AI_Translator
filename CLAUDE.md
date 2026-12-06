# Project Spec: AI Translator

---

## 0. Instructions for Claude Code

You are a senior full-stack engineer. Build this project **phase by phase** (Section 9).
- Before writing code, show me the folder tree and a short plan, then wait for my "OK".
- After each phase, run the linters and tests, fix any failures, and give me a short summary plus the commands to run the app.
- **Git: do NOT run any git commands** (no `git init`, `add`, `commit`, `branch`, `checkout`, `merge` or `push`, and no `gh`). I manage the repository and push to GitHub myself. At the end of each phase, give me the list of changed files and **suggest** a commit message in Conventional Commits style (`feat:`, `fix:`, `test:`, `docs:`, `refactor:`). Do not add any "Co-Authored-By" line anywhere.
- Create a proper `.gitignore` (Python, Node, `.env`, `*.db`, model caches) so I can commit safely.
- Do not add features that are not in this spec. If something is unclear, ask me.
- Never hard-code API keys. Read them from `.env` and provide a `.env.example`.

## 0.1 Technology versions (latest stable only)

- Use the **latest stable release** of every tool and library. Never use alpha, beta, RC or canary versions, and never use old majors.
- At the start of Phase 1, **check the current stable version of each dependency** (on npm or PyPI) and show me the list before installing it.
- Baseline as of Dec 2026, which is the minimum:
  - **React 19.3+**
  - **Vite 8+**
  - **TypeScript**, latest stable
  - **Tailwind CSS v4+**
  - **Node.js**, current Active LTS
  - **Python 3.14** (fall back to 3.13 only if a required ML library has no 3.14 wheels; tell me if that happens)
  - FastAPI, Pydantic v2 and SQLModel, all latest stable
- Python packages: use **uv** (`pyproject.toml` + `uv.lock`). Frontend: use **pnpm** with a committed lockfile. Pin exact versions through the lockfiles so builds are reproducible.
- Use only current APIs. Do not use deprecated patterns, for example Pydantic v1 syntax, `@app.on_event` (use lifespan instead), React class components, or `forwardRef` where React 19 does not need it.

## 0.2 Product & UX design (act as a senior product designer)

You are also an **expert product designer**. The UI must look like a real, polished product, not a tutorial demo.
- **Design system first**: before building screens, define design tokens (colours, typography scale, spacing, radius, shadows, motion durations) as Tailwind theme variables. Reuse them everywhere and use no random values.
- **Visual identity**: choose a deliberate, modern look with one accent colour, a good font pairing (for example Inter or Geist for UI and a mono font for code or IDs), generous whitespace, and a clear hierarchy. Avoid a generic "template" look.
- **Every state is designed**: empty, loading (skeletons, not just spinners), success, error (friendly message plus a retry action) and offline/slow.
- **Micro-interactions**: subtle transitions (150–250 ms), hover and focus states, and toasts for feedback. Respect `prefers-reduced-motion`.
- **Light and dark mode** that follows the system setting and can be toggled.
- **Responsive**: mobile-first, tested at 375 px, 768 px and 1280 px.
- **Accessibility (WCAG 2.2 AA)**: semantic HTML, labels, visible focus rings, full keyboard navigation, colour contrast ≥ 4.5:1, `aria-live` for dynamic results.
- **UX writing**: short, clear, human labels and error messages, with no technical jargon shown to users.
- Before the frontend phase, describe the layout of each screen in words (a wireframe), then build it.

## 0.3 Security (OWASP-minded)

- **Secrets** live only in environment variables, with `.env` in `.gitignore` and a `.env.example` containing placeholders. Validate settings at startup and fail fast if a required value is missing.
- **Input validation** on both client and server (Pydantic and Zod), with length limits and an allow-list for enums and language codes.
- **CORS**: an explicit allow-list of origins, never `*` in production.
- **Rate limiting** on public endpoints (for example `slowapi`), returning 429 with a clear message.
- **Security headers** (CSP, X-Content-Type-Options, Referrer-Policy, X-Frame-Options) from a middleware, plus HTTPS in deployment.
- **Errors**: never leak stack traces or internal details to clients. Log them server-side with a request id.
- **Dependencies**: `pip-audit` and `pnpm audit` run in CI, with Dependabot (or Renovate) config included.
- **Docker**: multi-stage builds, slim base images, **non-root user**, no secrets in images, and a healthcheck.
- **Never log** user text in full or any secrets. Log metadata only.

## 0.4 Maintainability & scalability

- **Stateless API** (no in-memory user state that breaks with multiple instances). Configuration comes from the environment (12-factor).
- **Async I/O** for network calls. Run CPU-heavy model inference in a thread pool so the event loop is never blocked.
- **Caching layer behind an interface** (in-memory by default, Redis-ready through config) so it can scale without code changes.
- **API versioning** (`/api/v1`), OpenAPI docs, and consistent error and response shapes.
- **Observability**: structured JSON logs, a request id middleware, a `/health` endpoint (liveness) and a `/ready` endpoint (models loaded).
- **Code organisation by feature**, small modules, and no circular imports. Write docstrings for public classes and functions explaining *why*, not *what*.
- **Pre-commit hooks** (ruff, formatting, type check) and an **ADR folder** (`docs/adr/`) with short notes for key decisions (for example "Why Strategy for providers").
- Do not mention Claude, Claude Code, or AI assistance anywhere in the code, comments, README or commit message suggestions.

## 0.5 Docker-only development (nothing installed on my PC)

My PC has only **Docker Desktop, Git and my code editor**. I do **not** want Python, Node, uv, pnpm or any library installed or upgraded locally.
- **Everything runs in containers**: the dev servers, tests, linters, type checks, package installs and scripts. Never run `pip`, `uv`, `npm`, `pnpm`, `python` or `node` directly on my machine.
- Provide **two compose setups**:
  - `docker-compose.yml` for **development**: source code bind-mounted with **hot reload** (`uvicorn --reload`, Vite dev server with `server.host = true` and file polling if needed on Windows). `node_modules` and `.venv` live in **named volumes**, not on my disk.
  - `docker-compose.prod.yml` for **production**: multi-stage builds, non-root user, no dev tools, and the frontend built and served by Nginx (or Caddy).
- Use **named volumes** for SQLite data and model caches (Hugging Face / Ultralytics weights) so models are downloaded only once.
- Pin base images to the stable version (for example `python:3.14-slim`, `node:<active-LTS>-alpine`). Do not use `latest` tags.
- Add a **`Makefile`** (and a `tasks.ps1` equivalent for Windows PowerShell) with short commands that wrap Docker:
  `make up`, `make down`, `make logs`, `make test`, `make lint`, `make format`, `make shell-backend`, `make add-py pkg=...`, `make add-js pkg=...`.
  Adding a dependency must happen **inside the container** and update the lockfile in the repo.
- Pre-commit checks run in a container too (`make check`), so I don't need pre-commit installed locally.
- Optionally, add a `.devcontainer/devcontainer.json` so VS Code can open the project inside the container.
- In every phase summary, give me **only Docker/make commands** to run, test and stop the app.

## 1. Goal

A web app where a user enters text, chooses the source and target languages (or uses auto-detect), and gets the translation. It should be clean, fast and pleasant to use.
**Core requirements** (must never be dropped): a UI to enter text and select source & target languages, a call to a translation service/model, and clear display of the translated text, plus a copy button and text-to-speech.

## 2. Features

**Must have (MVP)**
1. A text area (max 5,000 characters, with a live counter) and source and target language dropdowns that include "Auto-detect".
2. A **Swap languages** button.
3. A Translate button and Ctrl+Enter shortcut, a loading state, and clear error messages.
4. The result panel has **Copy** (with a "Copied!" toast) and **Listen** (text-to-speech using the browser's `speechSynthesis`, no backend needed).
5. The detected source language is shown when Auto-detect is used.
6. **Translation history**: the last 50 translations, stored in SQLite, with click to restore and delete.
7. **Pluggable translation providers** (see Section 4), selected through config and optionally in the UI.

**Nice to have (only if time remains)**
- Speech-to-text input through the browser's Web Speech API
- Dark mode
- A side-by-side comparison of two providers

## 3. Tech stack

| Layer | Choice |
|---|---|
| Frontend | React 19.3+ + TypeScript + Vite 8+, Tailwind CSS v4+, TanStack Query (server state), Zod (response validation) |
| Backend | Python 3.14 (uv), FastAPI, Pydantic v2, pydantic-settings, SQLModel + SQLite, httpx (async) |
| AI / translation | Hugging Face `transformers` with `facebook/nllb-200-distilled-600M` (local, free) **and** a free HTTP provider (MyMemory API). Google Cloud Translation is used only if `GOOGLE_API_KEY` is set. |
| Language detection | `langdetect` (or `fasttext` lid.176) |
| Quality | Backend: ruff, black, mypy, pytest + pytest-asyncio. Frontend: ESLint, Prettier, Vitest + React Testing Library. |
| DevOps | Docker + docker-compose, GitHub Actions CI (lint + test) |

## 4. Architecture and design principles

**Clean / layered architecture.** Dependencies point inward only.

```
api (routers, schemas)  →  services (use-cases)  →  domain (entities, interfaces)
                                         ↑
                    infrastructure (providers, repositories, db)
```

**SOLID, applied concretely**
- **S**: each class has one job. `TranslationService` orchestrates, providers translate, `HistoryRepository` persists.
- **O**: adding a new provider means adding a new class, **without editing** the service.
- **L**: every provider fully honours the `TranslationProvider` contract.
- **I**: keep small interfaces (`TranslationProvider`, `LanguageDetector`, `HistoryRepository`).
- **D**: services depend on abstractions (Python `Protocol`/ABC). Concrete classes are injected with FastAPI `Depends`.

**Design patterns to use (name them in code comments and the README)**
- **Strategy**: `TranslationProvider` with `NllbLocalProvider`, `MyMemoryProvider` and `GoogleTranslateProvider`.
- **Adapter**: each provider adapts an external API or model to our domain model `TranslationResult`.
- **Factory**: `ProviderFactory.create(name)` builds a provider from settings.
- **Repository**: `HistoryRepository` (interface) with `SqlHistoryRepository`.
- **Decorator**: `CachedTranslationProvider` wraps any provider with an LRU/TTL cache, keyed by (text, src, tgt, provider).
- **Singleton (through DI)**: the NLLB model is loaded once at startup (FastAPI lifespan).

**Domain model (example)**
```python
class TranslationRequest(BaseModel): text: str; source_lang: str | None; target_lang: str; provider: str | None
class TranslationResult(BaseModel): translated_text: str; detected_source_lang: str | None; provider: str; latency_ms: int
class TranslationProvider(Protocol):
    name: str
    async def translate(self, text: str, source: str | None, target: str) -> TranslationResult: ...
    def supported_languages(self) -> list[Language]: ...
```

**Error handling.** Create a domain exception hierarchy (`TranslationError`, `ProviderUnavailableError`, `UnsupportedLanguageError`, `TextTooLongError`). Map it to HTTP errors in one global exception handler with a consistent JSON shape `{ "error": { "code", "message" } }`. If the selected provider fails, **fall back** to the next provider (Chain of Responsibility, optional).

## 5. Folder structure

```
ai-translator/
├── backend/
│   ├── app/
│   │   ├── main.py                # app factory, lifespan, CORS, exception handlers
│   │   ├── core/                  # config.py (Settings), logging.py, exceptions.py
│   │   ├── domain/                # models.py, interfaces.py (Protocols)
│   │   ├── services/              # translation_service.py, history_service.py
│   │   ├── infrastructure/
│   │   │   ├── providers/         # nllb_local.py, mymemory.py, google.py, cached.py, factory.py
│   │   │   ├── detection/         # langdetect_detector.py
│   │   │   └── persistence/       # db.py, sql_history_repository.py
│   │   └── api/
│   │       ├── deps.py            # dependency injection wiring
│   │       └── v1/                # translate.py, languages.py, history.py, health.py
│   ├── tests/                     # unit/ (services with fake providers), integration/ (API)
│   ├── pyproject.toml
│   └── Dockerfile
├── frontend/
│   ├── src/
│   │   ├── api/                   # typed client + Zod schemas
│   │   ├── features/translate/    # components, hooks (useTranslate, useTextToSpeech)
│   │   ├── features/history/
│   │   ├── components/ui/         # Button, Select, TextArea, Toast (reusable)
│   │   └── App.tsx
│   └── Dockerfile
├── docker-compose.yml
├── .github/workflows/ci.yml
├── .env.example
└── README.md
```

## 6. API contract (`/api/v1`)

| Method | Path | Description |
|---|---|---|
| POST | `/translate` | body `TranslationRequest` → `TranslationResult` |
| GET | `/languages?provider=` | supported languages `[{code, name}]` |
| GET | `/providers` | available providers and their status |
| GET | `/history?limit=50` | recent translations |
| DELETE | `/history/{id}` | delete one item |
| GET | `/health` | liveness |

Use OpenAPI docs at `/docs`. Every endpoint has typed request and response schemas.

## 7. Code quality rules

- Type hints everywhere. `mypy --strict` passes on `app/`. TypeScript runs with `strict: true` and no `any`.
- Functions stay under about 30 lines. No magic numbers or strings (use constants or settings).
- No business logic in routers or React components. Logic goes in services and custom hooks.
- Use structured logging with request id and latency. Never use `print`.
- Validate input both client-side and server-side (max length, language codes).
- Frontend: accessible labels, keyboard support, a responsive layout, and debounce on auto-detect.

## 8. Testing

- **Unit tests**: `TranslationService` with a `FakeProvider` (success, failure plus fallback, cache hit), and the repository using in-memory SQLite.
- **API tests**: `httpx.AsyncClient`, covering the happy path and validation errors.
- **Frontend**: tests for the translate form and copy button.
- Target ≥ 80% coverage on `services/` and `domain/`.

## 9. Phases (build in this order)

1. **Scaffold**: monorepo, tooling, Docker, CI, and a health endpoint.
2. **Domain + service + MyMemory provider**, with tests.
3. **API endpoints** + error handling + DI.
4. **Frontend MVP**: form, languages, result panel, copy, TTS.
5. **NLLB local provider**, factory, cache decorator, and provider selector.
6. **History** (backend + UI).
7. **Polish**: README, screenshots or GIF, deployment.

## 10. Definition of done

- `make up` (Docker only) runs everything. The app works with **no paid API key**.
- CI is green: lint, type-check and tests.
- The README includes: project description, a demo GIF, an architecture diagram (Mermaid), the design patterns used and why, the setup steps, the API table, and a "How to add a new provider" section (which demonstrates the Open/Closed principle).
- Deployment: frontend on Vercel or Netlify, backend on Render or Hugging Face Spaces (the MyMemory provider is enough for the hosted version if the model is too large).
