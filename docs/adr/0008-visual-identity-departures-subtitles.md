# 8. Visual identity: "Departures × Subtitles"

- **Status:** Accepted
- **Date:** 2026-12-08

## Context

The first interface was clean and accessible but looked like a well-made template.
The goal was an identity people remember, rooted in what the app does (translation),
without hurting speed, readability or accessibility. Early directions built on glass,
glows and gradients were rejected as generic.

## Decision

- **Two modes, one instrument.** Light mode is a brushed-aluminium instrument with
  black split-flap tiles and a signal red, like a departures board. Dark mode is the same
  instrument in a velvet cinema, lit in subtitle yellow.
- **Two signature moments only.** A new translation flips in on the tiles (at most
  1.6 s, however long the board), and **Listen** lights each word as it is spoken
  (karaoke). Nothing else loops or plays on its own; the language-pair tiles flip once
  on load and when the pair changes.
- **Scripts stay correct.** Joined or combining scripts (Arabic, Persian, Urdu, Hebrew,
  Hindi, Bengali, Thai) get one tile per word, right to left where needed. Languages
  without spaces (Thai, Chinese, Japanese) are split into words by the browser's word
  segmenter, so tiles and karaoke agree on what a word is. Han, kana and Hangul tiles are
  wider.
- **No waiting.** Results over 160 characters (80 on narrow boards) skip the tiles and
  show as normal readable text, still with karaoke.
- **Real text first.** Tiles are hidden from assistive technology; the translation is
  always in the page as text with its language and direction, so screen readers, copy,
  find-in-page and browser translation use the real words.
- **Karaoke timing** comes from the voice's word-boundary events; voices that send none
  get an estimate from word length, which real events replace as soon as they arrive.
- **No animation library.** CSS keyframes and two small hooks (one timer for the whole
  board) are enough. Fonts are self-hosted: Saira (with its width axis) for the
  instrument, Geist for reading.

## Consequences

- Reduced motion turns off every flip; words are still highlighted while listening.
- Colour contrast is measured for every text and background pair in both modes
  (lowest: 4.93:1).
- The board logic is pure functions (`features/translate/board/segment.ts`), tested for
  each script rule.
