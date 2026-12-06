# 4. Strategy pattern for translation providers, with fallback

- **Status:** Accepted
- **Date:** 2026-12-06

## Context

The app must work with no paid API key (MyMemory, a local NLLB model) and use
Google Translate when a key is configured. Providers fail in different ways:
MyMemory has a 500-byte request limit, a daily quota, and reports errors inside
HTTP 200 responses; a local model may still be loading. Adding a provider must
not require changing the code that uses providers.

## Decision

- **Strategy:** every provider implements the `TranslationProvider` Protocol
  (`app/domain/interfaces.py`). `TranslationService` depends only on that Protocol;
  concrete providers are injected (Dependency Inversion).
- **Adapter:** each provider converts its external API or model into the domain
  `TranslationResult` and maps its own failures to domain exceptions
  (`ProviderUnavailableError`, `UnsupportedLanguageError`). Nothing else escapes.
- **Chain of Responsibility:** the service tries the requested provider first,
  then the others in configured order, skipping providers that do not support the
  language pair. Only provider failures trigger a fallback; invalid requests fail fast.
- **Language detection is provider-independent:** when no source language is given,
  the service detects it with a `LanguageDetector` (langdetect, run in a worker
  thread), so the detected language shown to the user does not depend on which
  provider answered, and providers that need a source language (NLLB) work too.
- Provider-specific constraints stay inside the adapter, for example MyMemory's
  request-size limit is handled by splitting text into chunks there.

## Consequences

- Adding a provider means writing one class and registering it; the service is
  not edited (Open/Closed).
- The service is unit-tested with fake providers, with no network or model.
- A request may be answered by a different provider than the one requested; the
  result always says which provider produced it.
