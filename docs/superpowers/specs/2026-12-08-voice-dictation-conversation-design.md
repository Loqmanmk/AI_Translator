# Voice: dictation and live conversation (frontend)

- **Date:** 2026-12-08
- **Status:** Draft for approval (builder check done; its calls are marked "builder-check call")
- **Scope:** frontend only (`frontend/`). The existing `/api/v1/translate` endpoint is reused
  unchanged. Every current feature stays as it is.

## 1. Intent and why

The app translates well but behaves like any online translator. The owner wants it to be
clearly more than "a simple Google Translate", for recruiters, a jury, teachers and users,
and wants **voice**: people should be able to talk to it.

Two additions:

- **Dictation:** speak instead of typing in the normal translator.
- **Live conversation:** two people face to face (say a tourist and a pharmacist), each
  speaking their own language. The app recognises what one says, translates it, shows it
  on the other person's side on the split-flap board and **reads it aloud with the karaoke
  highlight**, turn by turn. This is the "wow" feature; it builds on the Departures ×
  Subtitles identity (flip board, karaoke) rather than adding a new look.

## 2. Goals, non-goals, anti-goals

**Goals**
- A **Translate | Conversation** switch; Translate is today's screen plus a mic button.
- Conversation works on a phone laid flat on a table between two people (the far half is
  turned upside down) and on a desktop (two halves side by side).
- Same quality floor: WCAG 2.2 AA, keyboard use, reduced motion, light/dark, 375 / 768 /
  1280 px, strict CSP, friendly errors, no technical words shown to users.

**Non-goals (this round)**
- "Smart AI" features (idiom explanations, formal/casual variants): a separate next step,
  because they need a language-model decision (key or local model).
- Speech recognition on the server (Whisper), Firefox voice input, offline recognition.
- Saving or exporting whole conversations; automatic language detection in conversation.

**Anti-goals (a failure even if it "works")**
- The app hearing itself: recognising its own spoken translation as a new turn.
- A dead end in browsers without voice input (the mode must still be usable).
- Surprise recording: the mic must only listen after a tap, with a visible listening state.
- Losing what the user already typed when they start dictating.

## 3. Constraints

- Speech-to-text uses the browser's **Web Speech API** (`SpeechRecognition` /
  `webkitSpeechRecognition`): Chrome, Edge and Safari. TypeScript ships no types for it, so
  the project adds a small typed wrapper (`lib/`), with no new dependency.
- Chrome and Edge send the audio to their own speech service; this is said once, plainly, in
  the UI ("Voice is recognised by your browser's speech service").
- The microphone only works on `localhost` or HTTPS. The Nginx `Permissions-Policy` already
  allows it; the API's own header (`microphone=()`) only covers API responses and stays.
- Text-to-speech, karaoke and the flip board are reused as they are
  (`useTextToSpeech`, `FlipBoard`).
- Translation goes through the existing API client and engine choice; requests count toward
  the same 5,000-character limit and rate limit.
- Logic lives in hooks, not components; accessible names of existing controls do not change.

## 4. Approaches considered

| Approach | Trade-off | Outcome |
|---|---|---|
| **A. Browser speech + a second mode in the same page** | No server change, no key, no install; not in Firefox | **Chosen** |
| B. Same, but a separate page with a router | A routing dependency and two screens to maintain, no gain | Dropped |
| C. Server-side speech-to-text (local Whisper) | Works in Firefox, private; another multi-GB model, slow on CPU, several times the work | Dropped |

## 5. The design

### 5.1 Mode switch
- Under the page heading: a two-option switch **Translate | Conversation**
  (a radio group, so arrow keys move between options). The choice is remembered in local
  storage. The engine picker stays visible in both modes and applies to both.

### 5.2 Dictation (Translate mode)
- A mic button in the input well's bottom bar, next to Clear: name **"Start dictation"** /
  **"Stop dictation"**, pressed state while listening, a pulsing signal LED and the words
  "Listening…".
- Recognition language: the **From** language; with Auto-detect, the browser's language
  (`navigator.language`).
- Words appear live (interim results shown, final results kept) and are **appended** to what
  is already in the box, separated by a space. The character limit still applies.
- Stops on: tapping the button again, pressing Translate / Ctrl+Enter, silence (the browser
  ends the session), or leaving the mode. Translate is not triggered automatically.
- Unsupported browser: the button is disabled with the reason "Voice input isn't available
  in this browser". Mic permission denied: a toast "Allow the microphone to use voice
  input." No speech heard: a toast "I didn't catch that. Try again."

### 5.3 Conversation mode

```
phone (flat on a table)               desktop
┌──── person B (upside down) ───┐     ┌─── person A ───┬─── person B ───┐
│ Français ▾          [🎤 Parler]│     │ English ▾  🎤  │ Français ▾  🎤 │
│ board: "Où avez-vous mal ?"   │     │ board          │ board          │
├───────────────────────────────┤     │ turn log (shared, under both)    │
│ board: "Where does it hurt?"  │     └──────────────────────────────────┘
│ English ▾           [🎤 Speak]│
└──── person A ─────────────────┘
```

- **Two sides**, A and B, each with a language select and one big mic button labelled in that
  side's language where possible (fallback English), accessible name e.g.
  "Speak English" / "Speak French". Defaults: A = the Translate mode's From language (or the
  browser language when Auto-detect), B = the Translate mode's To language. A swap button
  exchanges them.
- **A turn:** tap your mic → your side shows "Listening…" and the live words → when the
  browser delivers the final words (or you tap again) the turn is sent: translate from your
  language to the other side's language → the **other side's board flips the translation in
  and it is read aloud** in the other language, with karaoke.
- **Never listen while speaking:** both mic buttons are disabled while a translation is
  pending or being read aloud; tapping the board's Stop ends the reading early. Only one mic
  can be open at a time.
- **Each side's board** shows the latest message *for that person* (what the other one said,
  translated). The speaker's own side shows their recognised words in plain text.
- **Turn log** below (or between, on desktop): each turn as a row — speaker side, original,
  translation — newest at the bottom, in memory only; **"Start over"** clears it. Turns are
  also saved to Recent translations by the existing API behaviour.
- **Phone layout:** under 768 px the two sides stack and side B is rotated 180° so the person
  across the table reads it the right way up. A "Side by side" toggle undoes the rotation
  for one person holding the phone.
- **No voice input (e.g. Firefox):** each side shows a small text field ("Type instead") and
  a Send button, so conversation still works; the notice explains voice needs Chrome, Edge or
  Safari. The same path makes the mode testable without a microphone.
- **Errors:** a failed translation shows on the speaker's side with "Try again" (re-sends the
  same words); no speech heard: "I didn't catch that. Tap to try again."; offline: the
  existing banner, mics disabled.
- **Reduced motion:** no flips (text appears at once); karaoke still highlights.

### 5.4 Accessibility
- Each side is a labelled region ("English side", "French side") with its own polite live
  region for incoming translations. The listening state is announced ("Listening").
- Upside-down text is visual only; reading order and focus order stay logical.
- The mic is never started by keyboard shortcuts alone without a focused button.

## 6. Testing and verification
- Unit tests with a fake `SpeechRecognition`: start/stop, interim vs final text, append
  behaviour, language choice, permission-denied and no-speech errors, unsupported browser.
- Conversation flow tests (fake recognition + fake speech): a full turn A→B, mics disabled
  while speaking, typed fallback, Start over, error + Try again, swap.
- Existing tests keep passing unchanged.
- Manual: Chrome on desktop and phone width, a real two-language exchange, Firefox fallback,
  light/dark, reduced motion. README feature list, screenshots and an ADR updated.

## 7. Left to the builder
- Component and hook split (e.g. `useSpeechRecognition`, `useConversation`,
  `ConversationPage`), exact copy of secondary labels, mic button visuals within the
  existing tokens, how the turn log scrolls.

## 8. Builder-check calls

- **Conversation keeps its own language pair** *(builder-check call)*: stored separately
  (its own local-storage key), first filled from Translate's From/To (browser language when
  From is Auto-detect). Changing or swapping sides never changes the Translate screen, and
  the reverse. If both sides would get the same language, side B takes the first other
  language in the list.
- **Mic labels and WCAG "label in name"** *(builder-check call)*: the button's visible text is
  the English name, e.g. **"Speak French"**, which is also its accessible name. Under it, a
  small decorative line in the side's own language (e.g. *Parler*, with `lang="fr"`,
  hidden from screen readers) comes from a short built-in table of common languages, and is
  simply left out for languages not in the table.
- **Phone screen in Conversation** *(builder-check call)*: the header, mode switch and engine
  picker stay at the top; below them the two sides fill the rest of the screen height (B
  rotated). The turn log sits **below both sides, never rotated**; on desktop it spans
  under the two columns. Recent translations is shown only in Translate mode.
- **Languages without voice support** *(builder-check call)*: the side selects offer every
  language the engine supports. If recognition rejects a language, that side says "Voice input
  isn't available for French in this browser. Type instead." and shows the typing field. If
  no voice can read the translation, it still flips onto the board, with a small note "No
  voice for French on this device"; reading aloud is best effort and never blocks the next turn.
