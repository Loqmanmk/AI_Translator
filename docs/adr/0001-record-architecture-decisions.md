# 1. Record architecture decisions

- **Status:** Accepted
- **Date:** 2026-12-06

## Context

Decisions such as "why a Strategy for providers" or "why Docker-only" are easy to
forget, and later contributors may undo them without knowing the reasons.

## Decision

We keep short Architecture Decision Records in `docs/adr/`, numbered in order.
Each one states the context, the decision and its consequences. A decision that
changes is not edited: a new ADR supersedes it.

## Consequences

- The reasons behind the design are kept next to the code and reviewed with it.
- Writing an ADR takes a few minutes, so we only write one for decisions that are
  hard to reverse or likely to be questioned.
