# 9. Voice input and a face-to-face Conversation mode

- **Status:** Accepted
- **Date:** 2026-12-08

## Context

The app translated typed text well but offered nothing a plain online translator does
not. Two voice features make it stand out: dictation (speak instead of typing) and a
Conversation mode where two people, each speaking their own language, hear each other
translated, turn by turn, on the flip board with karaoke.

## Decision

- **Browser speech recognition** (Web Speech API) instead of a server-side model such as
  Whisper. It needs no key, no install and no new backend code. Trade-offs: Chrome and Edge
  send the audio to their own speech service (the UI says so), and Firefox has no
  recognition. A server model would have been private and universal, but means another
  multi-gigabyte model and slow CPU inference.
- **A typed fallback everywhere voice is missing.** Without recognition (Firefox), or when the
  browser rejects a language, each side shows "Type instead", so the mode always works.
- **Never listen while speaking.** Both microphones stay disabled while a turn is being
  translated or read aloud, so the app cannot hear itself; one microphone at a time.
- **Conversation keeps its own language pair**, seeded once from the Translate screen and
  stored separately, so switching modes never changes the other screen's choice.
- **Mode switch in the same page** (a remembered radio group), not a second page with a
  router: no new dependency, and leaving a mode unmounts it, which stops its microphone and
  voice through the hooks' own cleanup.
- **On phones the far half is rotated 180°** so the phone can lie flat between two people;
  a "Side by side" toggle undoes it for one person holding the phone.

## Consequences

- No backend change: turns use `/api/v1/translate` and land in Recent translations.
- The microphone works only on `localhost` or HTTPS, which any real deployment provides.
- The "smart AI" features (idioms, formal or casual variants) remain a separate decision,
  because they need a language model (a key or a local model).
