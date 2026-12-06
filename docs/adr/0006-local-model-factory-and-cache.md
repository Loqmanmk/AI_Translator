# 6. Local NLLB model, provider factory and translation cache

- **Status:** Accepted
- **Date:** 2026-12-06

## Context

The app must work with no paid API key. MyMemory is free but has a small daily
quota shared by every user of a server. A local model (`facebook/nllb-200-distilled-600M`)
removes the quota and keeps text on the server, but it is large (2.46 GB of weights,
~3 GB of RAM) and slow to load. Hosted plans may not have room for it.

## Decision

- **Local model, loaded in the background.** The model is downloaded once into a
  named volume (Hugging Face cache) at a **pinned commit**, and loaded in a worker
  thread after startup. The provider reports `loading` until then; the service skips
  it and falls back to the next provider, so the API is usable immediately.
  `/ready` turns ready once loading has *finished*, successfully or not: an instance
  whose model failed to load still serves translations through the fallbacks.
- **CPU-only PyTorch** from the PyTorch CPU index (the default PyPI build pulls ~3 GB
  of CUDA libraries). Inference runs in a thread pool behind a semaphore.
- **Optional at build time.** The ML packages are a separate dependency group; the
  production image is built with or without them (`WITH_NLLB`). Without them the
  provider is skipped at startup and the same configuration still works.
- **Factory.** `ProviderFactory` builds providers by name from `TRANSLATION_PROVIDERS`
  (default `nllb,google,mymemory`). Providers that are not configured (Google without
  a key, NLLB without PyTorch) are skipped; an unknown name fails at startup.
- **Decorator.** `CachedTranslationProvider` wraps every provider with a cache behind
  the domain `Cache` port: in-memory LRU with TTL by default, Redis via `CACHE_URL`.
  Keys are SHA-256 hashes, so the user's text never appears in a cache key; a cache
  outage degrades to misses. Auto-detect requests are not cached.
- **Engine choice in the UI.** `/providers` reports each provider's live status; the
  frontend lists engines, disables those that are loading and polls until they are ready.

## Consequences

- The backend image grows by about 1 GB when built with the model; the first start
  downloads 2.46 GB, later starts load from the volume.
- Long texts on CPU take tens of seconds; the frontend and nginx allow up to 120 s for a
  translation, and the UI says when a request is slow.
- **Licence:** the NLLB weights are CC-BY-NC-4.0 (non-commercial use only). A commercial
  deployment must disable `nllb` in `TRANSLATION_PROVIDERS` or build with `WITH_NLLB=false`.
- Adding a provider is one class plus one registered builder (Open/Closed).
