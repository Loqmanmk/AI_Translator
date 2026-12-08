/**
 * Board model for the split-flap result display: how a translation is cut into tiles,
 * how tiles wrap into rows, and how spoken words map back onto tiles.
 *
 * Pure functions only, so the rules that keep every script readable are easy to test.
 * Word numbering lives in one place (`toWords`) so the tiles and the karaoke highlight
 * always agree on which word is which.
 */

export type TileKind = "glyph" | "space" | "break";

export interface Tile {
  text: string;
  kind: TileKind;
  /** Index in `toWords`; null for spaces and line breaks. */
  wordIndex: number | null;
  /** Full-width characters (Han, kana, Hangul) take 1.5 tile widths. */
  wide: boolean;
}

export interface Word {
  text: string;
  /** UTF-16 offset in the original text (what speech `boundary` events report). */
  start: number;
}

/** Scripts whose letters join or combine: one tile per word keeps them readable. */
export const WORD_TILE_LANGUAGES: ReadonlySet<string> = new Set([
  "ar",
  "fa",
  "ur",
  "he",
  "hi",
  "bn",
  "th",
]);
export const RTL_LANGUAGES: ReadonlySet<string> = new Set(["ar", "fa", "ur", "he"]);
export const WIDE_TILE_LANGUAGES: ReadonlySet<string> = new Set(["zh", "ja", "ko"]);
/** Written without spaces between words, so words come from the browser's word segmenter. */
export const NO_SPACE_LANGUAGES: ReadonlySet<string> = new Set(["th", "zh", "ja"]);

export const BOARD_MAX_GRAPHEMES = 160;
export const BOARD_MAX_GRAPHEMES_NARROW = 80;
export const NARROW_BOARD_PX = 480;
const WIDE_TILE_COLUMNS = 1.5;

const LATIN_POOL = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const ARABIC_POOL = "ابتثجحخدذرزسشصضطظعغفقكلمنهوي";
const GLYPH_POOLS: Readonly<Record<string, string>> = {
  ko: "가나다라마바사아자차카타파하고노도로모보소오조호",
  ja: "あいうえおかきくけこさしすせそたちつてとなにぬねの",
  zh: "的一是在不了有和人这中大为上个国我以要他时来用们",
  ru: "АБВГДЕЖЗИКЛМНОПРСТУФХЦЧШЭЮЯ",
  uk: "АБВГДЕЄЖЗИІЇКЛМНОПРСТУФХЦЧШЮЯ",
  el: "ΑΒΓΔΕΖΗΘΙΚΛΜΝΞΟΠΡΣΤΥΦΧΨΩ",
  ar: ARABIC_POOL,
  fa: ARABIC_POOL,
  ur: ARABIC_POOL,
  he: "אבגדהוזחטיכלמנסעפצקרשת",
  hi: "कखगघचछजझटठडढतथदधनपफबभमयरलवशसह",
  bn: "কখগঘচছজঝটঠডঢতথদধনপফবভমযরলশসহ",
  th: "กขคงจฉชซญดตถทธนบปผพฟภมยรลวศสหอ",
};

const graphemes = new Intl.Segmenter(undefined, { granularity: "grapheme" });

/** "zh-CN" → "zh": the rules depend on the script, which the primary subtag decides. */
function primary(language: string): string {
  return (language.toLowerCase().split(/[-_]/)[0] ?? "").trim();
}

export function isRtl(language: string): boolean {
  return RTL_LANGUAGES.has(primary(language));
}

export function glyphPoolFor(language: string): string {
  return GLYPH_POOLS[primary(language)] ?? LATIN_POOL;
}

export function countGraphemes(text: string): number {
  return Array.from(graphemes.segment(text)).length;
}

export function fitsBoard(text: string, boardWidthPx: number): boolean {
  const limit = boardWidthPx < NARROW_BOARD_PX ? BOARD_MAX_GRAPHEMES_NARROW : BOARD_MAX_GRAPHEMES;
  return countGraphemes(text) <= limit;
}

/** Split a space-free run into words; punctuation sticks to the word before it. */
function segmentRun(run: string, offset: number, language: string): Word[] {
  const words: Word[] = [];
  let leadingPunctuation = false;
  for (const part of new Intl.Segmenter(language, { granularity: "word" }).segment(run)) {
    const last = words.at(-1);
    if (last && (!part.isWordLike || leadingPunctuation)) {
      last.text += part.segment;
      leadingPunctuation = false;
    } else {
      words.push({ text: part.segment, start: offset + part.index });
      leadingPunctuation = !part.isWordLike;
    }
  }
  return words;
}

export function toWords(text: string, language: string): Word[] {
  const splitRuns = NO_SPACE_LANGUAGES.has(primary(language));
  const words: Word[] = [];
  for (const match of text.matchAll(/\S+/g)) {
    if (splitRuns) words.push(...segmentRun(match[0], match.index, language));
    else words.push({ text: match[0], start: match.index });
  }
  return words;
}

/** Tiles for the gap between two words: one space tile per run, a break per newline. */
function gapTiles(gap: string): Tile[] {
  const tiles: Tile[] = [];
  for (const part of gap.split("\n").entries()) {
    const [index, spaces] = part;
    if (index > 0) tiles.push({ text: "\n", kind: "break", wordIndex: null, wide: false });
    if (spaces.length > 0) tiles.push({ text: " ", kind: "space", wordIndex: null, wide: false });
  }
  return tiles;
}

function wordTiles(word: Word, wordIndex: number, language: string): Tile[] {
  const code = primary(language);
  if (WORD_TILE_LANGUAGES.has(code)) {
    return [{ text: word.text, kind: "glyph", wordIndex, wide: false }];
  }
  const wide = WIDE_TILE_LANGUAGES.has(code);
  return Array.from(graphemes.segment(word.text), ({ segment }) => ({
    text: segment,
    kind: "glyph" as const,
    wordIndex,
    wide,
  }));
}

export function toTiles(text: string, language: string): Tile[] {
  const tiles: Tile[] = [];
  let cursor = 0;
  toWords(text, language).forEach((word, index) => {
    tiles.push(...gapTiles(text.slice(cursor, word.start)));
    tiles.push(...wordTiles(word, index, language));
    cursor = word.start + word.text.length;
  });
  return tiles;
}

function tileWidth(tile: Tile): number {
  return tile.wide ? WIDE_TILE_COLUMNS : 1;
}

/** Break, space, or one word's glyph tiles: the pieces that wrapping never splits (mostly). */
function toUnits(tiles: Tile[]): Tile[][] {
  const units: Tile[][] = [];
  for (const tile of tiles) {
    const last = units.at(-1);
    const sameWord =
      last?.[0]?.kind === "glyph" && tile.kind === "glyph" && last[0].wordIndex === tile.wordIndex;
    if (last && sameWord) last.push(tile);
    else units.push([tile]);
  }
  return units;
}

function trimEnd(row: Tile[]): Tile[] {
  return row.at(-1)?.kind === "space" ? row.slice(0, -1) : row;
}

export function layoutRows(tiles: Tile[], columns: number): Tile[][] {
  const rows: Tile[][] = [];
  let row: Tile[] = [];
  let used = 0;
  const newRow = () => {
    rows.push(trimEnd(row));
    row = [];
    used = 0;
  };
  const place = (tile: Tile) => {
    if (used > 0 && used + tileWidth(tile) > columns) newRow();
    row.push(tile);
    used += tileWidth(tile);
  };
  for (const unit of toUnits(tiles)) {
    const first = unit[0];
    if (!first) continue;
    const width = unit.reduce((sum, tile) => sum + tileWidth(tile), 0);
    if (first.kind === "break") newRow();
    else if (first.kind === "space") {
      if (used > 0 && used + width <= columns) place(first);
    } else {
      if (used > 0 && used + width > columns) newRow();
      unit.forEach(place);
    }
  }
  if (row.length > 0) rows.push(trimEnd(row));
  return rows;
}

export function wordIndexAt(text: string, language: string, charIndex: number): number | null {
  const index = toWords(text, language).findIndex(
    (word) => charIndex >= word.start && charIndex < word.start + word.text.length,
  );
  return index === -1 ? null : index;
}
