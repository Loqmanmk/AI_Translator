# 2. Docker-only development

- **Status:** Accepted
- **Date:** 2026-12-06

## Context

Contributors should not need Python, Node, uv or pnpm installed on their machine,
and "works on my machine" problems caused by different local versions should not exist.

## Decision

- Every task (servers, tests, linters, type checks, dependency changes, pre-commit
  hooks) runs inside containers, wrapped by `make` targets and an equivalent
  `tasks.ps1` for Windows PowerShell.
- `docker-compose.yml` is the development stack: source is bind-mounted with hot
  reload; the Python virtualenv, `node_modules`, caches and the SQLite database live
  in **named volumes**, not on the host disk.
- `docker-compose.prod.yml` uses multi-stage images that run as non-root users on
  read-only filesystems, with healthchecks.
- CI runs the same `make` targets, so local results and CI results match.
- Base images are pinned to exact versions in `FROM` lines so Dependabot can update them.

## Consequences

- One prerequisite: Docker. Onboarding is `make up` (or `.\tasks.ps1 up`).
- Commands are a little slower than native ones because each starts a container.
- File watching on Windows bind mounts needs polling (enabled in the dev images).
- The backend dev container mounts the whole repository so repo-wide tools such as
  pre-commit can run there.
