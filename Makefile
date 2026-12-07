# Docker-only developer commands. Nothing here needs Python or Node on the host.
# Windows users without `make` can run the same tasks with: .\tasks.ps1 <task>

COMPOSE      := docker compose
COMPOSE_PROD := docker compose -f docker-compose.prod.yml
BACKEND      := $(COMPOSE) run --rm --no-deps backend
FRONTEND     := $(COMPOSE) run --rm --no-deps frontend
FE_INSTALL   := pnpm install --frozen-lockfile

.DEFAULT_GOAL := help
.PHONY: help env up down logs ps build test test-backend test-frontend lint lint-backend \
        lint-frontend format check audit audit-backend audit-frontend shell-backend \
        shell-frontend add-py add-py-dev add-js add-js-dev up-prod down-prod media clean

help: ## Show available commands
	@grep -E '^[a-zA-Z_-]+:.*?## ' $(MAKEFILE_LIST) | awk 'BEGIN {FS = ":.*?## "}; {printf "  \033[36m%-16s\033[0m %s\n", $$1, $$2}'

env: .env ## Create .env from .env.example if it is missing
.env:
	cp .env.example .env

# ---------------------------------------------------------------- stack
up: .env ## Start the dev stack (hot reload) in the background
	$(COMPOSE) up --build -d
	@echo "Frontend: http://localhost:5173  |  API docs: http://localhost:8000/docs"

down: ## Stop the dev stack
	$(COMPOSE) down

logs: ## Follow logs of the dev stack
	$(COMPOSE) logs -f --tail=100

ps: ## Show container status
	$(COMPOSE) ps

build: .env ## Rebuild dev images
	$(COMPOSE) build

# ---------------------------------------------------------------- quality
test: test-backend test-frontend ## Run all tests with coverage

test-backend: .env
	$(BACKEND) uv run --frozen pytest --cov --cov-report=term-missing

test-frontend: .env
	$(FRONTEND) sh -c "$(FE_INSTALL) && pnpm test:coverage"

lint: lint-backend lint-frontend ## Lint, type-check and verify formatting

lint-backend: .env
	$(BACKEND) sh -c "uv run --frozen ruff check . && uv run --frozen black --check . && uv run --frozen mypy"

lint-frontend: .env
	$(FRONTEND) sh -c "$(FE_INSTALL) && pnpm lint && pnpm typecheck && pnpm format:check"

format: .env ## Auto-format and auto-fix both apps
	$(BACKEND) sh -c "uv run --frozen ruff check --fix . && uv run --frozen black ."
	$(FRONTEND) sh -c "$(FE_INSTALL) && pnpm format"

check: .env ## Run pre-commit hooks (in a container) plus frontend checks
	$(COMPOSE) run --rm --no-deps -w /repo backend uv run --frozen --project backend pre-commit run --all-files
	$(MAKE) lint-frontend

audit: audit-backend audit-frontend ## Scan dependencies for known vulnerabilities

audit-backend: .env
	$(BACKEND) sh -c "uv export --quiet --frozen --no-emit-project --format requirements.txt -o /tmp/requirements.txt && uv run --frozen pip-audit --disable-pip --require-hashes -r /tmp/requirements.txt"

audit-frontend: .env
	$(FRONTEND) sh -c "$(FE_INSTALL) && pnpm audit --audit-level=high"

# ---------------------------------------------------------------- shells & dependencies
shell-backend: .env ## Open a shell in the backend container
	$(BACKEND) bash

shell-frontend: .env ## Open a shell in the frontend container
	$(FRONTEND) sh

add-py: .env ## Add a backend dependency: make add-py pkg=name
	@test -n "$(pkg)" || (echo "Usage: make add-py pkg=<name>" && exit 1)
	$(BACKEND) uv add $(pkg)

add-py-dev: .env ## Add a backend dev dependency: make add-py-dev pkg=name
	@test -n "$(pkg)" || (echo "Usage: make add-py-dev pkg=<name>" && exit 1)
	$(BACKEND) uv add --dev $(pkg)

add-js: .env ## Add a frontend dependency: make add-js pkg=name
	@test -n "$(pkg)" || (echo "Usage: make add-js pkg=<name>" && exit 1)
	$(FRONTEND) sh -c "$(FE_INSTALL) && pnpm add $(pkg)"

add-js-dev: .env ## Add a frontend dev dependency: make add-js-dev pkg=name
	@test -n "$(pkg)" || (echo "Usage: make add-js-dev pkg=<name>" && exit 1)
	$(FRONTEND) sh -c "$(FE_INSTALL) && pnpm add -D $(pkg)"

# ---------------------------------------------------------------- production
up-prod: .env ## Build and start the production stack on http://localhost:8080
	$(COMPOSE_PROD) up --build -d
	@echo "App: http://localhost:8080"

down-prod: ## Stop the production stack
	$(COMPOSE_PROD) down

media: .env ## Regenerate README media (docs/media) from the production stack
	$(COMPOSE_PROD) up --build -d
	$(COMPOSE_PROD) --profile media run --rm --build media

clean: ## Stop everything and DELETE volumes (dependencies, caches, local database)
	$(COMPOSE) down --volumes --remove-orphans
	$(COMPOSE_PROD) down --volumes --remove-orphans
