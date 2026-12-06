# syntax=docker/dockerfile:1
# Targets:
#   dev  - hot reload, dev tools, source bind-mounted by docker-compose.yml
#   prod - slim runtime: no dev tools, non-root, read-only friendly, healthcheck

FROM ghcr.io/astral-sh/uv:0.13.13 AS uv

# ---------------------------------------------------------------- base
FROM python:3.14.10-slim AS base
# uv uses exactly the image's interpreter: no PATH search (which silently skips any
# candidate it cannot inspect and then reports "no interpreter found") and no downloads.
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    UV_LINK_MODE=copy \
    UV_PYTHON=/usr/local/bin/python3.14 \
    UV_PYTHON_PREFERENCE=only-system \
    UV_PYTHON_DOWNLOADS=never \
    UV_PROJECT_ENVIRONMENT=/venv \
    PATH="/venv/bin:${PATH}" \
    HF_HOME=/models/huggingface \
    HF_HUB_DISABLE_TELEMETRY=1
# Production uses a dedicated high UID. The dev stack overrides it with 1000 (the
# frontend's `node` user) so both dev containers can edit the same bind-mounted files.
ARG APP_UID=10001
RUN groupadd --system --gid ${APP_UID} app \
    && useradd --system --uid ${APP_UID} --gid app --home-dir /home/app --create-home app

# ---------------------------------------------------------------- dev
FROM base AS dev
COPY --from=uv /uv /uvx /usr/local/bin/
# git is needed by pre-commit (`make check`); safe.directory lets it read the bind mount.
RUN apt-get update \
    && apt-get install -y --no-install-recommends git \
    && rm -rf /var/lib/apt/lists/*
ENV UV_CACHE_DIR=/cache/uv \
    PRE_COMMIT_HOME=/cache/pre-commit \
    GIT_CONFIG_COUNT=1 \
    GIT_CONFIG_KEY_0=safe.directory \
    GIT_CONFIG_VALUE_0=* \
    WATCHFILES_FORCE_POLLING=true
# Named volumes inherit ownership from these directories on first use.
RUN mkdir -p /venv /cache/uv /cache/pre-commit /data /models /repo/backend \
    && chown -R app:app /venv /cache /data /models /repo
USER app
WORKDIR /repo/backend
COPY --chown=app:app pyproject.toml uv.lock ./
RUN uv sync --frozen
EXPOSE 8000
# `uv sync` keeps the venv volume in step with uv.lock after dependency changes.
CMD ["sh", "-c", "uv sync --frozen && exec uvicorn app.main:create_app --factory --host 0.0.0.0 --port 8000 --reload --reload-dir app"]

# ---------------------------------------------------------------- builder
FROM base AS builder
COPY --from=uv /uv /usr/local/bin/
ENV UV_COMPILE_BYTECODE=1
WORKDIR /build
COPY pyproject.toml uv.lock ./
# WITH_NLLB=false builds a small image without PyTorch (MyMemory/Google only), for
# hosts with little memory or disk; the NLLB provider is then skipped at startup.
ARG WITH_NLLB=true
RUN --mount=type=cache,target=/root/.cache/uv \
    if [ "$WITH_NLLB" = "true" ]; then \
        uv sync --frozen --no-dev; \
    else \
        uv sync --frozen --no-dev --no-group nllb; \
    fi

# ---------------------------------------------------------------- prod
FROM base AS prod
COPY --from=builder /venv /venv
WORKDIR /app
COPY --chown=app:app app ./app
RUN mkdir -p /data /models && chown app:app /data /models
USER app
EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
    CMD ["python", "-c", "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/api/v1/health', timeout=3)"]
CMD ["uvicorn", "app.main:create_app", "--factory", "--host", "0.0.0.0", "--port", "8000", "--no-server-header"]
