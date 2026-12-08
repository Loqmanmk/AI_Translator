# Departures × Subtitles Redesign — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give the frontend the "Departures × Subtitles" identity: an aluminium instrument by day and a velvet cinema by night, with a split-flap board for results and karaoke highlighting while Listen plays.

**Architecture:** Pure, tested board logic (`segment.ts`: tiles, wrapping, thresholds, word indexes) feeds a flip-cascade hook and a `FlipBoard` component. `useTextToSpeech` reports the spoken word index, which the board highlights. Everything else is a restyle with new tokens. No backend or API changes.

**Tech Stack:** React 19, TypeScript strict, Tailwind CSS v4 tokens, Vitest + Testing Library, `@fontsource-variable/saira` 5.3.1 (OFL), Docker-only tooling.

**Spec:** `docs/superpowers/specs/2026-12-08-departures-subtitles-redesign-design.md`

## Global Constraints

- Frontend only (`frontend/`). No API, backend or data changes.
- **No git commands** by the implementer (CLAUDE.md). Tasks end with a checkpoint, not a commit; the owner commits.
- All commands run in Docker: `docker compose run --rm --no-deps frontend sh -c "pnpm install --frozen-lockfile && <cmd>"`; add packages with `.\tasks.ps1 add-js -Pkg <name>` (or `make add-js pkg=<name>`).
- CSP `script-src 'self'; style-src 'self'`: no inline `<style>`/`<script>`, no `eval`; CSSOM styles (React `style`) are allowed.
- Fonts self-hosted: Saira Variable for the instrument (tiles, labels, headings, buttons, language codes; condensed width on tiles); Geist Variable for reading text. Remove Geist Mono if unused.
- Text contrast ≥ 4.5:1 in both modes, measured.
- Character tiles: Latin, Cyrillic, Greek, Han, Japanese, Hangul. Word tiles: `ar`, `fa`, `ur`, `he`, `hi`, `bn`, `th`. RTL: `ar`, `fa`, `ur`, `he`.
- Board threshold: ≤ 160 graphemes (≤ 80 when the board is narrower than 480 px); otherwise reading mode.
- Tiles ≈ 26 × 40 px desktop, ≈ 18 × 28 px on phones; Han, kana, Hangul tiles ≈ 1.5× wider.
- Cascade: 6–12 random glyphs per tile at ~65 ms, ~28 ms stagger, whole cascade ≤ ~1.6 s; random glyphs from the target script.
- Karaoke colour `#FFD84D` with `#1A0F14` text; boundary fallback after ~600 ms without `boundary` events.
- Motion budget: only the flip cascade (translate; route tiles on language change), karaoke on Listen, and one page-load route-tile flip. Nothing loops. No sound. No animation library.
- Reduced motion: no flips, no load moment; karaoke still highlights.
- Restored-from-history results appear without the cascade.
- Keep accessible names used by tests: `From`, `To`, `Engine`, "Text to translate", region "Translation", region "Recent translations", "Translate", "Copy translation", "Clear text", "Swap languages", `Restore: …`, `Delete: …`, theme toggle names.
- Tiles are `aria-hidden`; the real translation stays in the DOM as text with correct `lang` and `dir` inside the polite live region.

## Review Focus

1. **Emoji, accents and combining marks** in character-tile languages must stay one tile each (grapheme clusters), never split into broken pieces. → Task 1 test `keeps grapheme clusters in one tile`.
2. **A Latin word inside an RTL result** (e.g. a brand name in Arabic) keeps its own word tile in the right place and the board stays RTL. → Task 1 test `word tiles keep embedded Latin words`.
3. **Translating again while a cascade is still running** shows only the new result, with no stray glyphs from the old timers. → Task 2 test `restarts cleanly when the result changes mid-cascade`.
4. **Pressing Stop mid-sentence, or a voice that sends no boundary events at first and then sends them late**, leaves no word highlighted after stop and never highlights two words at once. → Task 4 tests `stop clears the highlight` and `real boundary events replace the estimate`.
5. **Resizing the window while a result is shown** reflows the rows without losing or duplicating characters. → Task 3 test `reflows rows on resize without losing characters`.

---

### Task 1: Board model (pure functions)

**Files:**
- Create: `frontend/src/features/translate/board/segment.ts`
- Test: `frontend/src/features/translate/board/segment.test.ts`

**Interfaces:**
- Produces (exported from `segment.ts`):
  - `type TileKind = "glyph" | "space" | "break"`
  - `interface Tile { text: string; kind: TileKind; wordIndex: number | null; wide: boolean }`
  - `WORD_TILE_LANGUAGES: ReadonlySet<string>` = `ar, fa, ur, he, hi, bn, th`
  - `RTL_LANGUAGES: ReadonlySet<string>` = `ar, fa, ur, he`
  - `WIDE_TILE_LANGUAGES: ReadonlySet<string>` = `zh-CN, zh-TW, ja, ko`
  - `BOARD_MAX_GRAPHEMES = 160`, `BOARD_MAX_GRAPHEMES_NARROW = 80`, `NARROW_BOARD_PX = 480`
  - `isRtl(language: string): boolean`
  - `NO_SPACE_LANGUAGES: ReadonlySet<string>` = `th, zh-CN, zh-TW, ja` (written without spaces between words)
  - `toWords(text: string, language: string): { text: string; start: number }[]` — the single source of word numbering: whitespace-separated chunks; for `NO_SPACE_LANGUAGES` each chunk is split further with `Intl.Segmenter(language, { granularity: "word" })`, punctuation joined to the preceding word. `start` is the UTF-16 offset in `text`.
  - `toTiles(text: string, language: string): Tile[]` — character mode: one `glyph` tile per grapheme (`Intl.Segmenter` grapheme); word mode: one `glyph` tile per word from `toWords`; whitespace → one `space` tile; `\n` → `break` tile. `wordIndex` is the index in `toWords`; `null` for spaces and breaks.
  - `layoutRows(tiles: Tile[], columns: number): Tile[][]` — wraps at word boundaries; a word longer than `columns` is broken across rows; `break` starts a new row; rows never start with a `space`. A wide tile counts as 1.5 columns.
  - `fitsBoard(text: string, boardWidthPx: number): boolean` — grapheme count ≤ 160, or ≤ 80 when `boardWidthPx < 480`.
  - `wordIndexAt(text: string, language: string, charIndex: number): number | null` — index of the `toWords` word containing UTF-16 `charIndex`; `null` in whitespace or out of range.
  - `glyphPoolFor(language: string): string` — random flip glyphs from the target's script (Latin letters for `fr`, Hangul syllables for `ko`, Cyrillic for `ru`, Han for `zh-*`, kana for `ja`, Greek for `el`; Latin for anything else).

- [ ] **Step 1: Write the failing tests** in `segment.test.ts`:

```ts
it("makes one tile per grapheme for character languages", () => {
  expect(toTiles("Où ?", "fr").map((t) => t.text)).toEqual(["O", "ù", " ", "?"]);
});
it("keeps grapheme clusters in one tile", () => {
  expect(toTiles("👍🏽é", "fr").map((t) => t.text)).toEqual(["👍🏽", "é"]); // é as e + U+0301 in the input
});
it("makes one tile per word for joined scripts", () => {
  expect(toTiles("شكرًا لمساعدتك", "ar").filter((t) => t.kind === "glyph")).toHaveLength(2);
});
it("word tiles keep embedded Latin words", () => {
  expect(toTiles("أحب NLLB كثيرًا", "ar").map((t) => t.text)).toEqual(["أحب", " ", "NLLB", " ", "كثيرًا"]);
  expect(isRtl("ar")).toBe(true);
});
it("numbers words the same way as wordIndexAt", () => {
  const tiles = toTiles("Hola  mundo", "es");
  expect(tiles.find((t) => t.text === "m")?.wordIndex).toBe(1);
  expect(wordIndexAt("Hola  mundo", "es", 6)).toBe(1);
  expect(wordIndexAt("Hola  mundo", "es", 4)).toBeNull();
});
it("splits Thai into word tiles even without spaces", () => {
  expect(toTiles("สวัสดีครับ", "th").filter((t) => t.kind === "glyph").length).toBeGreaterThan(1);
});
it("wraps at word boundaries and breaks over-long words", () => {
  const rows = layoutRows(toTiles("ab cd efghij", "en"), 5);
  expect(rows.map((r) => r.map((t) => t.text).join(""))).toEqual(["ab cd", "efghi", "j"]);
});
it("starts a new row at line breaks and never starts a row with a space", () => {
  expect(layoutRows(toTiles("ab\ncd ef", "en"), 4).map((r) => r.map((t) => t.text).join(""))).toEqual(["ab", "cd", "ef"]);
});
it("counts wide tiles as 1.5 columns", () => {
  expect(layoutRows(toTiles("你好世界", "zh-CN"), 3).map((r) => r.length)).toEqual([2, 2]);
});
it.each([[160, 800, true], [161, 800, false], [80, 400, true], [81, 400, false]])(
  "fitsBoard with %i graphemes at %ipx is %s", (n, px, expected) => {
    expect(fitsBoard("a".repeat(n), px)).toBe(expected);
  });
it("picks flip glyphs from the target script", () => {
  expect(glyphPoolFor("ko")).toMatch(/^[가-힣]+$/);
  expect(glyphPoolFor("fr")).toMatch(/^[A-Z]+$/i);
});
```

- [ ] **Step 2: Run them to see them fail**
Run: `docker compose run --rm --no-deps frontend sh -c "pnpm install --frozen-lockfile && pnpm vitest run src/features/translate/board/segment.test.ts"`
Expected: FAIL (module not found).

- [ ] **Step 3: Implement `segment.ts`** with the exports above (`Intl.Segmenter` grapheme for character tiles; `toWords` for every word number, so tiles and karaoke always agree).

- [ ] **Step 4: Run the tests** (same command). Expected: all PASS.

- [ ] **Step 5: Checkpoint** — `pnpm lint && pnpm typecheck` in the container: no errors.

---

### Task 2: Flip cascade and reduced-motion hooks

**Files:**
- Create: `frontend/src/lib/usePrefersReducedMotion.ts`
- Create: `frontend/src/features/translate/board/useFlipCascade.ts`
- Test: `frontend/src/features/translate/board/useFlipCascade.test.ts`

**Interfaces:**
- Consumes: nothing from Task 1 at runtime (pool string is passed in).
- Produces:
  - `usePrefersReducedMotion(): boolean` (`useSyncExternalStore` on `(prefers-reduced-motion: reduce)`).
  - `FLIP_STEP_MS = 65`, `MIN_FLIPS = 6`, `MAX_FLIPS = 12`, `TILE_STAGGER_MS = 28`, `MAX_CASCADE_MS = 1600`
  - `useFlipCascade(finals: readonly string[], options: { pool: string; animate: boolean; key: string }): { shown: string[]; done: boolean }` — `shown[i]` is what tile `i` displays now. Space tiles (`" "`) never flip. When `animate` is false, `shown` equals `finals` immediately and `done` is true. A new `key` cancels all pending timers and restarts. The stagger shrinks for long tile lists so the last tile lands by `MAX_CASCADE_MS`.

- [ ] **Step 1: Write the failing tests** (Vitest fake timers, `renderHook`):

```ts
it("ends on the final text within the cascade limit", () => { /* advance 1600 ms → shown equals finals, done true */ });
it("shows random glyphs from the pool while flipping", () => { /* advance 100 ms → some shown[i] !== finals[i] and every one is in pool */ });
it("never flips spaces", () => { /* shown[spaceIndex] === " " at every step */ });
it("shows the final text at once when animate is false", () => { /* first render: shown === finals, done === true */ });
it("restarts cleanly when the result changes mid-cascade", () => {
  /* start key "a", advance 300 ms, rerender with new finals and key "b", advance 1600 ms → shown equals new finals; no old glyphs */
});
it("usePrefersReducedMotion follows the media query", () => { /* matchMedia mock matches → true */ });
```

- [ ] **Step 2: Run to see them fail**
Run: `... pnpm vitest run src/features/translate/board/useFlipCascade.test.ts` — Expected: FAIL.

- [ ] **Step 3: Implement both hooks.** Per tile: start delay `min(i × TILE_STAGGER_MS, scaled so the last starts at MAX_CASCADE_MS − MAX_FLIPS × FLIP_STEP_MS)`, then `MIN_FLIPS…MAX_FLIPS` random glyphs every `FLIP_STEP_MS`, then the final character. One `setTimeout` chain per tile, all cleared on key change and unmount.

- [ ] **Step 4: Run the tests** — Expected: PASS.

- [ ] **Step 5: Checkpoint** — lint and typecheck clean.

---

### Task 3: Design tokens, fonts and the `FlipBoard` component

**Files:**
- Modify: `frontend/package.json`, `frontend/pnpm-lock.yaml`, `frontend/pnpm-workspace.yaml` (via `add-js @fontsource-variable/saira@^5.3.1`; if pnpm adds a `minimumReleaseAgeExclude` entry, keep it tidy as before)
- Modify: `frontend/src/styles/index.css`
- Create: `frontend/src/features/translate/board/useBoardWidth.ts`
- Create: `frontend/src/features/translate/board/FlipBoard.tsx`
- Test: `frontend/src/features/translate/board/FlipBoard.test.tsx`

**Interfaces:**
- Consumes: Task 1 (`toTiles`, `layoutRows`, `fitsBoard`, `isRtl`, `glyphPoolFor`, `WIDE_TILE_LANGUAGES`), Task 2 (`useFlipCascade`).
- Produces:
  - Tokens in `index.css` (spec §5.1). Utilities used by later tasks: `bg-housing`, `bg-surface`, `bg-board`, `bg-tile`, `text-tile-ink`, `text-ink`, `text-ink-muted`, `text-signal`, `bg-signal`, `bg-key`, `text-key-ink`, `bg-spoken`, `text-spoken-ink`, `font-instrument` (Saira), `font-sans` (Geist); radii `rounded-housing` (24 px), `rounded-surface` (14 px), `rounded-key` (10 px), `rounded-tile` (4 px); keyframe utility `animate-flap` (one flap, 90 ms). Dark values switch under `.dark` as today.
  - `useBoardWidth(ref: RefObject<HTMLElement | null>): number` (px, from `ResizeObserver`).
  - `<FlipBoard text={string} language={string} animate={boolean} highlightedWord={number | null} />`
    - board mode when `fitsBoard`: tiles from `layoutRows(toTiles(...), columns)`, `columns = floor(width / tilePitch)` (tile 26 px + gap desktop, 18 px under 480 px; wide tiles 1.5×); wrapper `aria-hidden="true"`, `dir` from `isRtl`.
    - reading mode otherwise: `<p>` with one `<span data-word={i}>` per word.
    - always: the real text in a `<p lang={language} dir={…}>` that is visually hidden in board mode and is the visible text in reading mode (screen readers and copy read real text).
    - tiles and word spans whose `wordIndex === highlightedWord` get the spoken style.

- [ ] **Step 1: Write the failing tests** (`FlipBoard.test.tsx`; mock `ResizeObserver` and give the board 800 px):

```ts
it("shows short results as aria-hidden tiles and keeps the real text readable", () => {
  render(<FlipBoard text="Bonjour" language="fr" animate={false} highlightedWord={null} />);
  expect(screen.getByText("Bonjour")).toHaveAttribute("lang", "fr");
  expect(document.querySelector("[aria-hidden='true'] [data-tile]")).not.toBeNull();
});
it("uses reading mode above 160 graphemes", () => { /* 161 chars → no [data-tile]; visible text present */ });
it("lays Arabic out right to left with word tiles", () => { /* dir="rtl" on tiles wrapper and on the text; 2 tiles for 2 words */ });
it("highlights every tile of the spoken word", () => { /* highlightedWord=1 → tiles of word 1 have data-spoken="true", others not */ });
it("highlights the spoken word in reading mode", () => { /* long text, highlightedWord=2 → span[data-word="2"] has data-spoken */ });
it("reflows rows on resize without losing characters", () => {
  /* render at 800 px, fire ResizeObserver with 300 px → more rows; joined tile text (without spaces) unchanged */
});
```

- [ ] **Step 2: Run to see them fail** — `... pnpm vitest run src/features/translate/board/FlipBoard.test.tsx` — Expected: FAIL.

- [ ] **Step 3: Add Saira and the tokens** (spec §5.1 values; housing gradient and film grain as background layers in CSS, not images), keep the reduced-motion block, keep existing token names that other components still use until Task 6 restyles them.

- [ ] **Step 4: Implement `useBoardWidth` and `FlipBoard`.** Each tile renders `data-tile`, `data-spoken`, `animate-flap` while its shown glyph changes; split-face look via CSS gradient (hinge line).

- [ ] **Step 5: Run the tests** — Expected: PASS. Then the whole suite (`pnpm test`): existing tests still pass.

- [ ] **Step 6: Checkpoint** — lint, typecheck, `format:check` clean.

---

### Task 4: Karaoke in `useTextToSpeech`

**Files:**
- Modify: `frontend/src/features/translate/hooks/useTextToSpeech.ts`
- Test: `frontend/src/features/translate/hooks/useTextToSpeech.test.ts`

**Interfaces:**
- Consumes: Task 1 `wordIndexAt(text, language, charIndex)` and `toWords` (the estimate walks `toWords`; the language is the one already passed to `speak`).
- Produces: `useTextToSpeech()` additionally returns `spokenWord: number | null`. Constants `BOUNDARY_GRACE_MS = 600`, `ESTIMATED_MS_PER_CHAR = 70`. `speak`, `stop`, `canSpeak`, `supported`, `speaking` unchanged.

- [ ] **Step 1: Write the failing tests** (extend the fake utterance with `onboundary` and `onstart`):

```ts
it("follows boundary events word by word", () => {
  /* speak "Hola mundo", fire onstart, onboundary {name:"word", charIndex:5} → spokenWord === 1 */
});
it("estimates the rhythm when the voice sends no boundary events", () => {
  /* onstart, advance 600 ms → spokenWord === 0; advance (4+1)*70 ms → 1 */
});
it("real boundary events replace the estimate", () => {
  /* onstart, advance 700 ms (estimate running), then onboundary charIndex 5 → 1, and estimate timers stopped (advance 2 s → still driven only by events) */
});
it("stop clears the highlight", () => { /* speaking, spokenWord 1, stop() → null */ });
it("the end of speech clears the highlight", () => { /* onend → spokenWord null, speaking false */ });
```

- [ ] **Step 2: Run to see them fail** — Expected: FAIL.

- [ ] **Step 3: Implement.** On `onstart`: arm a `BOUNDARY_GRACE_MS` timer that starts the estimate (word durations = `(word.text.length + 1) × ESTIMATED_MS_PER_CHAR` over `toWords(text, language)`); on the first `boundary` with `name === "word"`: cancel estimate timers and use `wordIndexAt`. Clear everything on `onend`, `onerror`, `stop()` and unmount.

- [ ] **Step 4: Run the tests** — Expected: PASS (all existing TTS tests too).

- [ ] **Step 5: Checkpoint** — lint and typecheck clean.

---

### Task 5: The instrument — page layout, route tiles, board in the result

**Files:**
- Create: `frontend/src/features/translate/board/RouteTiles.tsx`
- Modify: `frontend/src/features/translate/TranslatorPage.tsx`, `components/ResultPanel.tsx`, `components/SourcePanel.tsx`, `components/LanguageBar.tsx`, `components/CharacterCounter.tsx`, `components/ProviderSelect.tsx`, `frontend/src/App.tsx`
- Test: `frontend/src/features/translate/TranslatorPage.test.tsx` (update + new cases)

**Interfaces:**
- Consumes: Tasks 2–4 (`FlipBoard`, `useFlipCascade`, `usePrefersReducedMotion`, `spokenWord`).
- Produces:
  - `<RouteTiles from={string | null} to={string} />` — two small tile groups with uppercase codes (`EN`, `FR`; `AUTO` when `from` is null and nothing detected yet); flips when codes change and once on mount; static under reduced motion; `aria-hidden` (the selects carry the meaning).
  - `ResultPanel` keeps region "Translation", its idle/loading/slow/error states and wording, and renders `<FlipBoard animate={!fromHistory && !reducedMotion} highlightedWord={speech.spokenWord} …>` on success. Loading shows the first board row cycling (static "Translating…" under reduced motion).
  - Layout per spec §5.2: header (LED + "Translator" + theme toggle), h1 + Engine picker, the instrument (route row with From/swap/To and `RouteTiles`, input well with Clear/counter/Translate key, board, controls row "Detected … · engine · time" + Listen + Copy), then the history.

- [ ] **Step 1: Update/add tests in `TranslatorPage.test.tsx`:**

```ts
it("shows the translation on the board and keeps the real text for assistive tech", async () => {
  /* translate "Hello" → within(resultRegion()).getByText("Bonjour") has lang="fr"; [data-tile] exists */
});
it("does not run the cascade for a result restored from history", async () => {
  /* restore an item → every [data-tile] shows its final glyph immediately */
});
it("shows the route as tiles that follow the language choice", async () => {
  /* choose To = German → route shows DE (aria-hidden tiles, query by data-route-to text) */
});
```
Keep every existing test; adjust only selectors that relied on removed markup (not accessible names).

- [ ] **Step 2: Run to see the new ones fail** — `... pnpm vitest run src/features/translate` — Expected: new tests FAIL.

- [ ] **Step 3: Implement `RouteTiles` and the new layout**; restyle the listed components with Task 3 tokens (Saira for labels, codes, buttons; Geist for the input text). Translate key: `bg-key text-key-ink rounded-key` with a hard 3 px bottom shadow that collapses on press.

- [ ] **Step 4: Run the full suite** — `pnpm test` — Expected: all PASS.

- [ ] **Step 5: Checkpoint** — lint, typecheck, format check clean; open `http://localhost:5173` (dev stack) and translate once in light and dark.

---

### Task 6: Departures list and shared UI restyle

**Files:**
- Modify: `frontend/src/features/history/components/HistoryPanel.tsx`, `HistoryEntry.tsx`
- Modify: `frontend/src/components/ui/Button.tsx`, `IconButton.tsx`, `Select.tsx`, `Toast.tsx`, `Skeleton.tsx`, `TextArea.tsx`, `frontend/src/components/OfflineBanner.tsx`, `ThemeToggle.tsx`
- Modify: `frontend/src/styles/index.css` (drop tokens no longer used; drop `@fontsource-variable/geist-mono` import and package if nothing uses `font-mono`)
- Test: `frontend/src/features/history/HistoryPanel.test.tsx`

**Interfaces:**
- Consumes: Task 3 tokens.
- Produces: `HistoryEntry` renders a departures row: route `ES › EN` (Saira, uppercase codes from `source_lang ?? detected_source_lang ?? "auto"` and `target_lang`), one-line text snippet (Geist), relative time, `Restore: …` and `Delete: …` buttons (names unchanged). Header row `Route · Text · Time` is visual only (`aria-hidden`). Mobile: route + time on line one, text on line two.

- [ ] **Step 1: Update the history tests** — language pair assertions become `"EN › ES"` and `"FR › ES"` (auto-detected source); all other assertions unchanged.

- [ ] **Step 2: Run to see them fail** — `... pnpm vitest run src/features/history` — Expected: the route assertions FAIL.

- [ ] **Step 3: Implement the departures row and restyle the shared UI** (keys with hard shadow, `rounded-key`; selects as surfaces; toasts as dark pills with Saira; offline banner with the signal LED).

- [ ] **Step 4: Run the full suite** — Expected: all PASS.

- [ ] **Step 5: Checkpoint** — lint, typecheck, format check clean.

---

### Task 7: Verification, contrast and media

**Files:**
- Modify (only if a check fails): files from Tasks 3–6
- Modify: `docs/media/*` (regenerated), `README.md` (feature line and screenshots caption if wording changes)
- Create: `docs/adr/0008-visual-identity-departures-subtitles.md` (short: why B × C, motion budget, scripts rule)

**Interfaces:** none new.

- [ ] **Step 1: Measure contrast** in the dev stack (browser console script as in Phase 4) for every text/background pair in both modes, including tile text on tiles, `#1A0F14` on `#FFD84D`, muted text on housing. Expected: every pair ≥ 4.5:1; adjust tokens if not.
- [ ] **Step 2: Manual pass** at 375 / 768 / 1280 px in light and dark: translate EN→FR, EN→AR (RTL word tiles), EN→KO (wide tiles), a 5,000-character text (reading mode), Listen (karaoke), restore from history (no cascade), keyboard only, and with reduced motion emulated.
- [ ] **Step 3: Run the CI-equivalent checks:** `.\tasks.ps1 check`, `.\tasks.ps1 test`, `.\tasks.ps1 audit` — Expected: all exit 0.
- [ ] **Step 4: Regenerate media:** `.\tasks.ps1 media`; review the screenshots; update the media script selectors only if names changed.
- [ ] **Step 5: Write ADR 0008** and add it to the README ADR table.
- [ ] **Step 6: Hand-off** — list changed files and suggest one commit message for the owner, e.g. `feat: redesign the UI as a split-flap instrument with karaoke listening`.
