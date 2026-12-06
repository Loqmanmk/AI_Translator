# 3. TypeScript 6.0 and ESLint 10 for the frontend toolchain

- **Status:** Accepted
- **Date:** 2026-12-06

## Context

The project policy is to use the latest stable version of every tool. In December 2026:

- **TypeScript 7.0** (the native compiler) is the latest stable release, but the
  latest `typescript-eslint` (8.74) only supports TypeScript `>=4.8.4 <6.1.0`.
  Without it we would lose type-aware lint rules (for example the `no-explicit-any`
  and unsafe-`any` checks).
- **ESLint 10** is the latest stable release, but `eslint-plugin-jsx-a11y` 6.10.2
  (our accessibility linter) has not declared ESLint 10 in its peer range yet.

## Decision

- Use **TypeScript `~6.0.3`**. TypeScript 6 is the bridge release to 7: the
  configuration avoids every option that 7 removes (`strict`, `moduleResolution:
  bundler`, no `baseUrl`, `verbatimModuleSyntax`, `erasableSyntaxOnly`), so code that
  compiles on 6 is expected to compile on 7 unchanged.
- Use **ESLint 10** and allow it for `eslint-plugin-jsx-a11y` through
  `peerDependencyRules` in `frontend/pnpm-workspace.yaml`. We checked that the
  plugin loads and reports issues under ESLint 10.

## Consequences

- Upgrade to TypeScript 7 as soon as `typescript-eslint` supports it (Dependabot
  opens the update; CI shows whether it is compatible).
- Remove the `peerDependencyRules` entry once `eslint-plugin-jsx-a11y` declares
  ESLint 10 support.
