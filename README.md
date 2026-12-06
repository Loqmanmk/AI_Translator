# AI Translator

A web app to translate text between languages, with auto-detection, copy and
text-to-speech. It works with no paid API key.

> **Status:** Phase 1 (scaffold). The translator itself is built in the next phases.
> The full README (architecture diagram, design patterns, API table, demo) comes with the final phase.

## Requirements

Only **Docker Desktop** (with Docker Compose v2) and Git. Python, Node and all
libraries run inside containers.

## Quick start

| Task | Linux / macOS | Windows PowerShell |
|---|---|---|
| Start the dev stack | `make up` | `.\tasks.ps1 up` |
| Follow logs | `make logs` | `.\tasks.ps1 logs` |
| Stop | `make down` | `.\tasks.ps1 down` |
| Run all tests | `make test` | `.\tasks.ps1 test` |
| Lint, type-check, format check | `make lint` | `.\tasks.ps1 lint` |
| Auto-format | `make format` | `.\tasks.ps1 format` |
| Pre-commit hooks + frontend checks | `make check` | `.\tasks.ps1 check` |
| Dependency vulnerability scan | `make audit` | `.\tasks.ps1 audit` |
| Add a backend package | `make add-py pkg=name` | `.\tasks.ps1 add-py -Pkg name` |
| Add a frontend package | `make add-js pkg=name` | `.\tasks.ps1 add-js -Pkg name` |
| Production stack | `make up-prod` | `.\tasks.ps1 up-prod` |
| All commands | `make help` | `.\tasks.ps1 help` |

The first `up` creates `.env` from `.env.example`.

Once the stack is running:

- Frontend: <http://localhost:5173>
- API docs (OpenAPI): <http://localhost:8000/docs>
- Health: <http://localhost:8000/api/v1/health> · Readiness: <http://localhost:8000/api/v1/ready>
- Production stack (`up-prod`): <http://localhost:8080>

> If PowerShell blocks the script, run it once with:
> `powershell -ExecutionPolicy Bypass -File .\tasks.ps1 up`

## Project layout

```
backend/    FastAPI service (Python 3.14, uv)
frontend/   React + TypeScript + Vite + Tailwind CSS (pnpm)
docs/adr/   Architecture decision records
```

## Documentation

- [Architecture decision records](docs/adr/)
