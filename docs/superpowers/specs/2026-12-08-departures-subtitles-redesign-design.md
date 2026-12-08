# Redesign: "Departures × Subtitles" (frontend)

- **Date:** 2026-12-08
- **Status:** Draft for approval (builder check done; its calls are marked "builder-check call")
- **Scope:** frontend only (`frontend/`). No API, backend or data changes.

## 1. Intent and why

The app works and is accessible, but it looks like a well-made template. The owner
wants a design that makes **recruiters, everyday users, a jury and teachers** say
"wow": professional, friendly, high quality and animated, and clearly different from
typical projects, "as if a professional designer made it".

The chosen direction grounds the "wow" in the subject itself, translation:

- **Departures** (light mode): the translator is a precise, beautifully made
  instrument, between a Braun radio and a modern airport. Translations arrive on
  mechanical **split-flap tiles** that flip into place.
- **Subtitles** (dark mode): the same instrument in a velvet cinema room.
- **The fusion:** when **Listen** plays, each spoken word's tiles light up
  subtitle-yellow, karaoke-style, in both modes. It is a real learning aid
  (pronunciation), not only decoration.

Approved mockup: `.superpowers/brainstorm/combined-b-c.html` (local, git-ignored).

## 2. Goals, non-goals, anti-goals

**Goals**
- A distinctive visual identity with two signature moments: the **flip cascade** on
  translate and the **karaoke highlight** on listen.
- Translation history presented as a **departures list**.
- Same quality floor as today: WCAG 2.2 AA, keyboard use, `prefers-reduced-motion`,
  light/dark (system default plus toggle), responsive at 375 / 768 / 1280 px, strict CSP.

**Non-goals**
- No new product features beyond the two signature moments and the history
  presentation. Feature set, API calls and data stay the same.
- No sound effects (the flip "click" from the mockup notes is dropped).
- No backend, API, Docker or CI changes other than what the frontend build needs.

**Anti-goals (a failure even if it "works")**
- Tiring or busy: motion that plays when nobody asked for it, or loops.
- Broken writing: splitting Arabic, Persian, Urdu, Hindi, Bengali or Thai into
  per-letter tiles (their letters join or combine), or showing RTL text left to right.
- Waiting for animation: a long result that takes many seconds to become readable.
- Hiding the text: screen readers, copy, search or translation tools getting tiles
  instead of the real translation.
- Generic looks: glass cards, glowing gradients, the template "SaaS card kit".

## 3. Constraints

- Stack stays: React 19, TypeScript strict, Tailwind v4 tokens in `src/styles/index.css`,
  TanStack Query, Zod. Logic in hooks, not components (spec §7).
- CSP `script-src 'self'; style-src 'self'`: no inline `<style>`/`<script>`, no `eval`.
  Styles set from JS through the CSSOM (React `style` prop, `element.style`) are allowed.
- Fonts self-hosted through `@fontsource-variable/*` (no external requests).
- Behaviour tests rely on roles and accessible names (`From`, `To`, `Engine`,
  "Text to translate", "Translation", "Recent translations", button names). Keep them,
  or update the tests deliberately where a name genuinely changes.
- Contrast ≥ 4.5:1 for text in both modes, measured (as done in Phase 4).
- No animation library is required; CSS keyframes plus small hooks are enough
  (avoids a dependency). Builder may revisit if a library is clearly better.

## 4. Approaches considered

| Round | Directions | Outcome |
|---|---|---|
| 1 | Aurora Glass, Neural Flow, Kinetic Light | Rejected: variations of the 2026 template (dark + glow + glass), effects without an idea. |
| 2 | **A** Living Script (alphabets wave, text crystallises from real scripts), **B** Departures (split-flap instrument), **C** Subtitles (cinema subtitles, karaoke on listen) | Owner chose **B + C combined**. |

Why B + C: B gives an instantly memorable, tactile first impression (recruiters, jury);
C turns Listen into a meaningful, educational moment (users, teachers). A was elegant
but the least tied to everyday use.

## 5. The design

### 5.1 Identity tokens

| Role | Light ("instrument") | Dark ("cinema") |
|---|---|---|
| Page / housing | `#EEF0F3` → `#D8DCE2` brushed-aluminium gradient | velvet `#3A2029` → `#160C11` radial, faint film grain |
| Surface (input well, list) | `#FFFFFF`, 1 px `#C9CED6` inset | `#FFFFFF0D`, 1 px `#FFFFFF1F` inset |
| Board | `#101114` | `#0B0609` |
| Tile face / text | `#23262C`/`#1B1D22` split by a 2 px hinge line; text `#F3F1EA` | same tiles; text `#F3F1EA` |
| Ink / muted text | `#1D2026` / `#5B616C` | `#F1E6EA` / `#B49AA6` |
| Signal accent | red `#E2412F` (status LED, detected language) | subtitle yellow `#FFD84D` |
| Primary action | black key `#1D2026`, white label | yellow key `#FFD84D`, `#1A0F14` label |
| Spoken word (karaoke) | `#FFD84D` tile with `#1A0F14` text, soft glow | same |

Values are starting points; tune for the measured ≥ 4.5:1 contrast.

**Type:** **Saira Variable** (self-hosted; width and weight axes) for the instrument:
tiles, labels, headings, buttons, language codes. Tiles use a condensed width.
**Geist Variable** (already installed) stays for reading text: the input text, long
results, history snippets. Geist Mono is removed if nothing uses it any more.

**Shape language:** physical and machined. Housing radius 24 px, surfaces 14 px,
keys 10 px with a hard 3 px bottom shadow (pressable), tiles 4 px. No glow except
the LED and the spoken word.

### 5.2 Layout (desktop; mobile stacks the same order)

```
┌──────────────────────────────────────────────────────────────┐
│ ● Translator                                    [theme]      │  header: LED + wordmark
├──────────────────────────────────────────────────────────────┤
│ Translate                                   Engine [Auto ▾]  │  h1 + engine picker
│ ┌─ instrument ───────────────────────────────────────────┐   │
│ │ From [Auto-detect ▾]  ⇄  To [French ▾]    route: EN ▸ FR│   │  route tiles flip on change
│ │ ┌ input well ───────────────────────────────────────┐ │   │
│ │ │ Could you tell me where the nearest pharmacy is?   │ │   │
│ │ │ ✕  48 / 5,000                       [Translate ⏎] │ │   │
│ │ └────────────────────────────────────────────────────┘ │   │
│ │ ┌ board ─────────────────────────────────────────────┐ │   │
│ │ │ P O U V E Z - V O U S   M E   D I R E              │ │   │  split-flap tiles
│ │ │ O Ù   S E   T R O U V E   L A                      │ │   │
│ │ └────────────────────────────────────────────────────┘ │   │
│ │ Detected English · NLLB · 1.2 s       [▶ Listen][Copy] │   │
│ └────────────────────────────────────────────────────────┘   │
│ Departures (recent translations)                             │
│ ROUTE    TEXT                                 TIME           │
│ ES › EN  Muchas gracias por tu ayuda…         2 min  Restore 🗑│
└──────────────────────────────────────────────────────────────┘
```

Input and board are stacked (the board is wide, which tiles need), unlike today's
side-by-side panels. Text is left-aligned (right-aligned for RTL targets).

### 5.3 Signature 1: the flip board

- **Segmentation.** Split the result into graphemes with `Intl.Segmenter`.
  - **Character tiles** (one grapheme per tile) for Latin, Cyrillic, Greek, Han,
    Japanese kana/kanji and Hangul targets.
  - **Word tiles** (one word per tile, `Intl.Segmenter` word granularity) for joined or
    combining scripts: `ar`, `fa`, `ur`, `he`, `hi`, `bn`, `th`.
  - The rule is chosen by **target language code** (a small list in one module).
- **Direction.** `ar`, `fa`, `ur`, `he` render the board `dir="rtl"` (rows start on the right).
- **Wrapping.** Rows wrap at word boundaries to the board's measured width
  (`ResizeObserver`); a word longer than a row breaks across rows.
- **Cascade.** Each tile cycles through 6–12 random glyphs (~65 ms each) before landing,
  staggered ~28 ms per tile; the whole cascade is capped at about **1.6 s**. Random
  glyphs come from the target's own script (Latin letters for French, Hangul for Korean…).
  The language-pair route tiles flip too, before the board.
- **Long results.** Results up to about **160 graphemes** use the board. Longer results
  use **reading mode**: the same panel shows normal readable text (Geist, the reading
  size) with no tiles, after a short flip of the route tiles only. Nobody waits.
- **Tile size** *(builder-check call)*: tiles scale with the board width
  (about 26 × 40 px on desktop, down to about 18 × 28 px on phones). On boards
  narrower than about 480 px the board threshold drops to about **80 graphemes**, so a
  phone never shows a very tall board. Han, kana and Hangul tiles are about 1.5× wider
  (full-width characters).
- **Changing languages** *(builder-check call)*: picking another language or swapping
  flips only the route tiles; the board keeps its result until the next translation.
- **Restored from history:** tiles appear without the cascade (it is not new).
- **Idle / loading / error states.**
  - Idle: an empty board with a quiet line "Your translation will appear here."
  - Loading: tiles in the first row cycle in place (the board "searching"); after 5 s
    the existing "Taking longer than usual…" message appears.
  - Error: plain readable message on the board, red LED, existing "Try again".
- **Accessibility.** The tiles are `aria-hidden`. The real translation is in the DOM as
  text with the correct `lang` and `dir`, inside the existing polite live region, so
  screen readers, copy, browser translation and find-in-page use real text.

### 5.4 Signature 2: karaoke on Listen

- Uses `speechSynthesis` `boundary` events (`charIndex`) to know which word is being
  spoken; map that index to the board's tiles (or to word spans in reading mode) and
  light them `#FFD84D`. Words already spoken return to normal.
- **Fallback:** some voices (often network voices) send no boundary events. If none
  arrives within ~600 ms of start, advance the highlight on an estimate based on each
  word's length and the utterance rate.
- Stop / end / error clears the highlight. Behaviour of the Listen button (disabled
  with a reason when no voice exists) is unchanged.

### 5.5 History as a departures list

- The visible heading stays **"Recent translations"** *(builder-check call: the
  departures look carries the theme; the plain title keeps the page clear and the
  tests' names stable)*. A list (role `region` "Recent translations" with list items)
  styled as a departures display: **route** (`ES › EN`, Saira), **text** (one-line snippet, Geist),
  **time** ("2 min"), **Restore** and **Delete** (same accessible names as today).
- Mobile: two lines per row (route + time, then text), actions on the right.
- Empty, loading and error states keep their current wording in the new style.

### 5.6 Motion budget

- Only two user-triggered moments animate: the flip cascade (translate, language-pair
  change) and the karaoke highlight (listen). One page-load moment: the route tiles
  flip once when the app opens.
- Small interaction feedback stays (key press-down, focus rings, toasts).
- Nothing loops or plays on its own after that.
- **Reduced motion:** no flips (text and tiles appear at once), no load moment;
  karaoke still highlights words (a colour change, not movement).

### 5.7 Other components

Header, engine picker, language selects, swap, Clear, counter, Copy/Listen, toasts,
offline banner and theme toggle are restyled with the new tokens and shape language;
their behaviour and accessible names stay the same.

## 6. Testing and verification

- Existing frontend tests keep passing; update only where a name or structure
  intentionally changes.
- New unit tests: segmentation (character vs word tiles, RTL list, grapheme handling
  of emoji and accents), long-result threshold, karaoke mapping from `charIndex` to
  words, the no-boundary fallback, reduced-motion path (no cascade).
- Lint, `tsc`, Prettier, coverage as today; `make check`, `make test`.
- Manual/visual: light and dark at 375 / 768 / 1280 px; measured contrast ≥ 4.5:1;
  keyboard-only pass; an Arabic and a Korean translation; a 5,000-character result.
- Regenerate README media with `make media` and update screenshots.

## 7. Left to the builder

- Exact token values after contrast measurement; the 160-grapheme threshold and timing
  numbers within the stated limits.
- Component and hook split (e.g. `FlipBoard`, `useFlipCascade`, `useKaraoke`), CSS
  keyframes versus the Web Animations API.
- Whether Geist Mono is still needed.
- Updating the ADR list with a short ADR for the visual identity if useful.
