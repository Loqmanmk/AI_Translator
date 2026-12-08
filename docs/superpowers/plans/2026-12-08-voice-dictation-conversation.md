# Voice: Dictation and Live Conversation — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add voice dictation to the Translate screen and a face-to-face Conversation mode in which each person speaks their own language and hears the other in theirs, with the flip board and karaoke.

**Architecture:** A typed wrapper over the browser's Web Speech recognition feeds one hook (`useSpeechRecognition`). Dictation is a thin hook on top of it in Translate mode. Conversation is a new feature folder: a languages hook (own stored pair), a turn-taking hook that combines recognition, the existing translate API call and the existing `useTextToSpeech`, and presentational components that reuse `FlipBoard`. A remembered mode switch chooses the screen. No backend change.

**Tech Stack:** React 19, TypeScript strict, Tailwind v4 tokens, TanStack Query, Zod, Vitest + Testing Library; Docker-only tooling.

**Spec:** `docs/superpowers/specs/2026-12-08-voice-dictation-conversation-design.md`

## Global Constraints

- Frontend only; `/api/v1/translate` reused unchanged. Every existing feature, test and accessible name stays.
- **No git commands** by the implementer (CLAUDE.md); tasks end with a checkpoint; the owner commits.
- All commands in Docker: `docker compose run --rm --no-deps frontend sh -c "pnpm install --frozen-lockfile >/dev/null && <cmd>"`.
- No new dependencies. Speech recognition via `window.SpeechRecognition ?? window.webkitSpeechRecognition`, typed by the project.
- CSP unchanged (no inline scripts/styles, no eval). Logic in hooks, not components; functions ~30 lines; no magic numbers.
- Never listen while speaking: mics disabled while a turn is translating or being read aloud; one mic open at a time.
- Copy (exact): "Start dictation" / "Stop dictation"; "Listening…"; "Voice input isn't available in this browser"; "Allow the microphone to use voice input."; "I didn't catch that. Try again."; "Voice is recognised by your browser's speech service."; "Voice input isn't available for {Language} in this browser. Type instead."; "No voice for {Language} on this device"; "Start over"; "Side by side"; mode options "Translate" / "Conversation"; mic button name "Speak {Language}"; typed fallback label "Type instead" and button "Send".
- Conversation keeps its own stored pair (key `translator.conversation`), seeded from Translate's From/To (browser language when From is Auto-detect); sides never equal (B takes the first other language).
- Phone (< 768 px): sides stacked, side B rotated 180°, "Side by side" toggle removes the rotation; turn log below both sides, never rotated; Recent translations only in Translate mode.
- Mode remembered under `translator.mode` (`"translate" | "conversation"`, default `"translate"`).
- WCAG 2.2 AA; reduced motion: no flips, karaoke still highlights.

## Review Focus

1. **The app hearing itself:** a mic tapped while a translation is being read aloud must not open. → Task 4 test `mics stay closed while a translation is read aloud`.
2. **Dictating into text that is already there (and near the limit):** words are appended after a space, never replacing; going over 5,000 shows the existing over-limit warning, nothing is cut. → Task 2 test `appends dictated words to existing text`.
3. **Leaving a mode mid-listen or mid-speech:** switching Translate ↔ Conversation stops recognition and speech. → Task 3 test `switching mode stops listening and speaking`.
4. **An empty or whitespace-only recognition result:** no translate request; the side shows "I didn't catch that. Try again." → Task 4 test `ignores empty recognition results`.
5. **A failed turn (e.g. rate limit):** the error shows on the speaker's side, Try again re-sends the same words, the turn log gets one entry, not two. → Task 4 test `retries a failed turn once without duplicating it`.

---

### Task 1: Speech recognition wrapper and hook

**Files:**
- Create: `frontend/src/lib/speechRecognition.ts`
- Create: `frontend/src/features/voice/useSpeechRecognition.ts`
- Test: `frontend/src/features/voice/useSpeechRecognition.test.ts`
- Create: `frontend/src/test/speech.ts` (shared fakes for later tasks)

**Interfaces:**
- Produces (`lib/speechRecognition.ts`): minimal types `SpeechRecognitionLike` (`lang`, `continuous`, `interimResults`, `start()`, `stop()`, `abort()`, `onresult`, `onerror`, `onend`) and `getSpeechRecognition(): (new () => SpeechRecognitionLike) | null`.
- Produces (`features/voice/useSpeechRecognition.ts`):
  - `type RecognitionProblem = "not-allowed" | "no-speech" | "language-not-supported" | "other"`
  - `interface ListenOptions { language: string; continuous: boolean; onFinal: (text: string) => void; onProblem: (problem: RecognitionProblem) => void }`
  - `useSpeechRecognition(): { supported: boolean; listening: boolean; interim: string; start(options: ListenOptions): void; stop(): void }` — `start` while listening restarts; `stop` and unmount abort; `interim` clears on end. Error codes map: `not-allowed`/`service-not-allowed` → `"not-allowed"`, `no-speech` → `"no-speech"`, `language-not-supported` → itself, else `"other"`; `aborted` is ignored.
- Produces (`test/speech.ts`): `FakeRecognition` (records instances; `emitResult(text, isFinal)`, `emitError(code)`, `emitEnd()`), `installRecognition(): typeof FakeRecognition.instances`, `installSpeechSynthesis(voices: string[])` returning the fake synth (shape as in `useTextToSpeech.test.ts`, with `onstart`/`onboundary`).

- [ ] **Step 1: Write the failing tests**

```ts
it("is unsupported without a recognition API", () => { /* supported false; start() does nothing */ });
it("listens in the requested language and reports final words", () => {
  /* installRecognition; start({language:"fr", continuous:true, ...}); instance.lang === "fr";
     emitResult("bonj", false) → interim "bonj"; emitResult("bonjour", true) → onFinal("bonjour"), interim "" */
});
it("maps browser errors to problems and ignores aborts", () => {
  /* emitError("not-allowed") → onProblem("not-allowed"); "service-not-allowed" → "not-allowed";
     "no-speech" → "no-speech"; "language-not-supported" → itself; "network" → "other"; "aborted" → not called */
});
it("stops listening on stop and on unmount", () => { /* listening false after stop; abort called on unmount */ });
```

- [ ] **Step 2: Run to see them fail** — `... pnpm vitest run src/features/voice` — Expected: FAIL (module not found).
- [ ] **Step 3: Implement** the wrapper (feature-detect on `window`, no global type augmentation beyond the wrapper's own interfaces) and the hook (one recognition instance per `start`, kept in a ref).
- [ ] **Step 4: Run the tests** — Expected: PASS.
- [ ] **Step 5: Checkpoint** — lint, typecheck, format check clean.

---

### Task 2: Dictation in Translate mode

**Files:**
- Create: `frontend/src/features/voice/useDictation.ts`
- Create: `frontend/src/features/voice/MicButton.tsx`
- Modify: `frontend/src/features/translate/components/SourcePanel.tsx`, `frontend/src/features/translate/TranslatorPage.tsx`, `frontend/src/styles/index.css` (listening pulse, reduced-motion safe)
- Test: `frontend/src/features/translate/TranslatorPage.test.tsx`

**Interfaces:**
- Consumes: Task 1 `useSpeechRecognition`, `test/speech.ts`.
- Produces:
  - `useDictation({ text, setText, language }: { text: string; setText: (t: string) => void; language: string }): { supported: boolean; listening: boolean; interim: string; toggle(): void; stop(): void }` — `language` is the From code or `navigator.language` when it is `AUTO_DETECT` (the caller resolves it); final words are appended with a single separating space; problems become toasts with the exact copy.
  - `<MicButton listening supported label onClick size="sm" | "lg" />` — `aria-pressed`, visible "Listening…" next to it while listening, disabled with `title`/name "Voice input isn't available in this browser" when unsupported.
  - `SourcePanel` gets `dictation` prop; Translate (button and Ctrl+Enter) calls `dictation.stop()` first.

- [ ] **Step 1: Write the failing tests** in `TranslatorPage.test.tsx` (new `describe("dictation")`):

```ts
it("appends dictated words to existing text", async () => {
  /* type "Hello"; click "Start dictation"; recognition.lang === navigator.language (From is Auto-detect);
     emitResult("my friend", true) → textbox value "Hello my friend"; button now "Stop dictation" until emitEnd */
});
it("listens in the From language when one is chosen", async () => { /* select From = French → lang "fr" */ });
it("disables dictation with a reason when the browser has no voice input", () => {
  /* no installRecognition → button "Voice input isn't available in this browser" is disabled */
});
it("asks for the microphone when permission is refused", async () => {
  /* emitError("not-allowed") → toast "Allow the microphone to use voice input." */
});
it("stops dictation when translating", async () => { /* listening, press Ctrl+Enter → recognition.abort called */ });
```

- [ ] **Step 2: Run to see them fail** — Expected: FAIL.
- [ ] **Step 3: Implement** `useDictation`, `MicButton`, wire into `SourcePanel` (bottom bar, after Clear) and `TranslatorPage`.
- [ ] **Step 4: Run the full suite** — Expected: all PASS, existing tests unchanged.
- [ ] **Step 5: Checkpoint** — lint, typecheck, format check clean.

---

### Task 3: Mode switch

**Files:**
- Create: `frontend/src/features/conversation/useModePreference.ts`
- Create: `frontend/src/features/conversation/components/ModeSwitch.tsx`
- Create: `frontend/src/features/conversation/ConversationPanel.tsx` (placeholder region "Conversation" this task; filled in Task 5)
- Modify: `frontend/src/features/translate/TranslatorPage.tsx`
- Test: `frontend/src/features/conversation/ModeSwitch.test.tsx`

**Interfaces:**
- Produces: `type Mode = "translate" | "conversation"`; `useModePreference(): { mode: Mode; setMode(mode: Mode): void }` (storage key `translator.mode`, Zod-validated, default `"translate"`); `<ModeSwitch mode onChange />` — `role="radiogroup"` named "Mode" with two `role="radio"` options "Translate" / "Conversation", arrow keys move and select.
- `TranslatorPage`: heading row + engine picker + switch always; Translate mode = today's content incl. Recent translations; Conversation mode = `<ConversationPanel provider={…} languages={…} defaults={{ source, target }} />` and no history. On mode change: stop dictation and speech.

- [ ] **Step 1: Write the failing tests**

```ts
it("switches to Conversation and hides the translate form and history", async () => {
  /* click radio "Conversation" → aria-checked true; no textbox "Text to translate"; no region "Recent translations"; region "Conversation" present */
});
it("remembers the mode", () => { /* after choosing, unmount + render → Conversation still checked */ });
it("moves between modes with the arrow keys", async () => { /* focus Translate radio, ArrowRight → Conversation checked */ });
it("switching mode stops listening and speaking", async () => {
  /* start dictation, switch mode → recognition.abort called; speechSynthesis.cancel called */
});
```

- [ ] **Step 2: Run to see them fail** — Expected: FAIL.
- [ ] **Step 3: Implement** the hook, the switch (Saira labels, key-style segmented control with the existing tokens) and the `TranslatorPage` branching.
- [ ] **Step 4: Run the full suite** — Expected: all PASS.
- [ ] **Step 5: Checkpoint** — lint, typecheck, format check clean.

---

### Task 4: Conversation logic

**Files:**
- Create: `frontend/src/features/conversation/useConversationLanguages.ts`
- Create: `frontend/src/features/conversation/useConversation.ts`
- Create: `frontend/src/features/conversation/speakWords.ts`
- Test: `frontend/src/features/conversation/useConversation.test.tsx`

**Interfaces:**
- Consumes: Task 1 hook, `translateText` from `@/api/queries`, `useTextToSpeech` (`speak`, `stop`, `speaking`, `spokenWord`, `canSpeak`), `browserTargetLanguage`/`AUTO_DETECT`.
- Produces:
  - `type Side = "a" | "b"`
  - `useConversationLanguages(available: readonly Language[] | undefined, seed: { source: string; target: string }): { a: string; b: string; setLanguage(side: Side, code: string): void; swap(): void }` — stored under `translator.conversation`; seed: a = source (or `navigator.language` primary code when `AUTO_DETECT`), b = target; if equal, b = first other offered code; `setLanguage` keeps sides distinct the same way.
  - `interface Turn { id: number; from: Side; original: string; translated: string; sourceLang: string; targetLang: string }`
  - `useConversation({ provider, languages, available }): { turns: Turn[]; latest: Record<Side, Turn | undefined>; listening: Side | null; interim: string; pending: Side | null; problem: { side: Side; message: string; canRetry: boolean } | null; reading: Side | null; spokenWord: number | null; noVoice: Side | null; voiceInput: boolean; typedOnly: Record<Side, boolean>; listen(side: Side): void; send(side: Side, text: string): void; retry(): void; stopReading(): void; startOver(): void }`
    - `latest.b` is the newest turn *translated into b's language* (what person B reads).
    - `listen` is a no-op while `pending` or `reading` is set (never listen while speaking); single utterance (`continuous: false`); final text → `send`.
    - `send` trims; empty → problem "I didn't catch that. Try again." with no request; otherwise translate with `source_lang` = speaker's language (never auto), `target_lang` = other side; success appends one turn and speaks it in the target language when `canSpeak`, else sets `noVoice` to the listening side (cleared on the next turn).
    - Failure: `problem` on the speaker's side with the API's friendly message, `canRetry: true`; `retry` re-sends the same text; the turn is appended only on success.
    - Recognition `language-not-supported` → `typedOnly[side] = true` and problem "Voice input isn't available for {Language} in this browser. Type instead."; `not-allowed` → "Allow the microphone to use voice input."; `no-speech` → "I didn't catch that. Try again.".
    - `startOver` clears turns, problem, notes; stops recognition and reading.
  - `speakWords.ts`: `SPEAK_WORD: Readonly<Record<string, string>>` — `en: "Speak", fr: "Parler", es: "Hablar", de: "Sprechen", it: "Parla", pt: "Falar", nl: "Spreek", ar: "تحدّث", ru: "Говорить", tr: "Konuş", hi: "बोलिए", ja: "話す", ko: "말하기", "zh-CN": "说话", "zh-TW": "說話"` and `speakWordFor(code: string): string | undefined`.

- [ ] **Step 1: Write the failing tests** (`mockApi` for `/translate`, `installRecognition`, `installSpeechSynthesis(["en-US", "fr-FR"])`, a QueryClient wrapper):

```ts
it("seeds its own pair from Translate and keeps the sides distinct", () => {
  /* seed {source:"auto", target:"fr"}, navigator.language "fr-FR" → a "fr" would equal b → b becomes first other code ("en") */
});
it("translates a spoken turn and reads it to the other side", async () => {
  /* a="en", b="fr"; listen("a"); final "Where does it hurt?" → POST body {text, source_lang:"en", target_lang:"fr", provider:null};
     turns.length 1; latest.b.translated === reply; speechSynthesis.speak called with lang "fr-FR"; reading === "b" */
});
it("mics stay closed while a translation is read aloud", async () => {
  /* after the turn above (reading "b"), listen("b") → no new recognition instance; after utterance.onend → listen("b") opens one with lang "fr" */
});
it("ignores empty recognition results", async () => { /* final "   " → no POST; problem.message "I didn't catch that. Try again." */ });
it("retries a failed turn once without duplicating it", async () => {
  /* first POST → 429 friendly error → problem on "a" with canRetry; retry() → second POST same body → success → turns.length 1 */
});
it("falls back to typing when the browser cannot hear a language", async () => {
  /* emitError("language-not-supported") → typedOnly.a true; message mentions the language name */
});
it("notes when no voice can read the translation", async () => {
  /* voices only en-US, b="fr" → turn added, speak not called, noVoice === "b" */
});
it("starts over", () => { /* after a turn, startOver() → turns empty, latest both undefined */ });
```

- [ ] **Step 2: Run to see them fail** — Expected: FAIL.
- [ ] **Step 3: Implement** the three modules (state in `useReducer` for turns/problem/pending so each transition is one function; history invalidation via `queryClient.invalidateQueries({ queryKey: queryKeys.history })` after a successful turn).
- [ ] **Step 4: Run the tests** — Expected: PASS.
- [ ] **Step 5: Checkpoint** — lint, typecheck, format check clean.

---

### Task 5: Conversation screen

**Files:**
- Modify: `frontend/src/features/conversation/ConversationPanel.tsx`
- Create: `frontend/src/features/conversation/components/ConversationSide.tsx`, `TurnLog.tsx`
- Modify: `frontend/src/styles/index.css` (`.conversation-table`, rotation of side B under 768 px unless `data-layout="side-by-side"`, full-height sides on phones)
- Test: `frontend/src/features/conversation/ConversationPanel.test.tsx`

**Interfaces:**
- Consumes: Tasks 1–4 (`MicButton`, `useConversation`, `useConversationLanguages`, `speakWordFor`), `FlipBoard`, `Select`, `Button`, `IconButton` (swap), `usePrefersReducedMotion`.
- Produces: `<ConversationPanel provider languages defaults />` rendering region "Conversation" with:
  - two `ConversationSide` regions named "{Language} side" (e.g. "English side", "French side"), each: language select labelled "Language" (unique via side context: "Language for the English side"), `MicButton size="lg"` named "Speak {Language}" with a decorative `speakWordFor` line (`lang`, `aria-hidden`), the speaker's interim/last words as plain text, the board (`FlipBoard text={latest[side].translated} language={side lang} animate={!reducedMotion} highlightedWord={reading === side ? spokenWord : null}`) inside a polite live region, problem text with "Try again" when `canRetry`, the "No voice for {Language} on this device" note, and — when voice input is unsupported or `typedOnly[side]` — a "Type instead" text field + "Send" button.
  - between the sides: "Swap languages" icon button; above: the notice "Voice is recognised by your browser's speech service." (or, without voice input, "Voice needs Chrome, Edge or Safari. You can type instead.").
  - `TurnLog` list (named "Conversation so far") of turns: side language code, original, translation; "Start over" button; empty state "Your conversation will appear here."
  - a "Side by side" toggle button (`aria-pressed`) shown under 768 px; side B wrapper carries `data-rotated="true"` when rotated.
  - while a side is being read aloud, a "Stop" button on that side calls `stopReading()`; while offline (`useOnlineStatus`), both mics and Send are disabled and the existing offline banner shows.
  - `MicButton`'s "Listening…" text sits in a `role="status"` element so the listening state is announced.

- [ ] **Step 1: Write the failing tests** (no recognition installed → typed path, which is also the Firefox path):

```ts
it("runs a typed turn from one side to the other", async () => {
  /* type in English side "Type instead": "Where does it hurt?" → Send → within French side region: findByText(reply) with lang "fr"; TurnLog has 1 item */
});
it("names each mic after its language", () => { /* installRecognition → buttons "Speak English", "Speak French"; decorative "Parler" aria-hidden with lang="fr" */ });
it("disables both mics while a translation is read aloud", async () => { /* after a spoken turn, both "Speak …" buttons disabled; enabled after onend */ });
it("shows the error on the speaker's side and retries", async () => { /* 500 → English side shows message + "Try again" → click → reply appears in French side */ });
it("swaps the languages", async () => { /* click "Swap languages" → regions now "French side" first select value fr… (a=fr, b=en) */ });
it("starts over", async () => { /* after a turn, click "Start over" → "Your conversation will appear here." */ });
it("stops reading aloud on request", async () => { /* during reading, click "Stop" on the French side → speechSynthesis.cancel called; mics enabled */ });
it("disables the mics and Send while offline", () => { /* navigator.onLine false → "Send" and "Speak …" disabled */ });
it("turns the far side upside down on phones until Side by side is pressed", () => {
  /* matchMedia("(max-width: 767px)") true → side B data-rotated="true"; click "Side by side" → "false" */
});
```

- [ ] **Step 2: Run to see them fail** — Expected: FAIL.
- [ ] **Step 3: Implement** the components and CSS (rotation via `transform: rotate(180deg)` on the side B wrapper; reading/focus order unchanged).
- [ ] **Step 4: Run the full suite** — Expected: all PASS.
- [ ] **Step 5: Checkpoint** — lint, typecheck, format check clean; open the dev stack in Chrome: a spoken EN↔FR exchange at 1280 px and 375 px, light and dark, reduced motion.

---

### Task 6: Verification, docs and media

**Files:**
- Modify (only if a check fails): files from Tasks 1–5
- Modify: `README.md` (features: dictation and Conversation mode; browser support note), `scripts/media/capture_demo.py` (add a Conversation screenshot `screenshot-conversation.png` using the typed path), `docs/media/*`
- Create: `docs/adr/0009-voice-input-and-conversation-mode.md` (browser speech vs server Whisper, never-listen-while-speaking rule, own language pair, typed fallback) and add it to the README ADR table

- [ ] **Step 1: Measure contrast** of every new text/background pair in both modes (browser console, as before). Expected: all ≥ 4.5:1.
- [ ] **Step 2: Manual pass** in Chrome: dictation in EN and FR; a two-person EN↔FR conversation with real mic and voices; permission refused; Firefox typed fallback; 375 / 768 / 1280 px; keyboard only (radio switch with arrows, mics, Send); reduced motion.
- [ ] **Step 3: CI-equivalent checks:** `tasks.ps1 check`, `test`, `audit` — Expected: exit 0.
- [ ] **Step 4: Regenerate media** (`tasks.ps1 media`) and review the images.
- [ ] **Step 5: Write ADR 0009 and update the README.**
- [ ] **Step 6: Hand-off** — changed files and a suggested commit message, e.g. `feat: add voice dictation and a face-to-face conversation mode`.
