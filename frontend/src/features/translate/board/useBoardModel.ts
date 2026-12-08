import { type RefObject, useMemo } from "react";

import {
  fitsBoard,
  glyphPoolFor,
  isRtl,
  layoutRows,
  NARROW_BOARD_PX,
  type Tile,
  toTiles,
  toWords,
  WORD_TILE_LANGUAGES,
} from "./segment";
import { useBoardWidth } from "./useBoardWidth";
import { useFlipCascade } from "./useFlipCascade";

/** Width assumed before the first measurement (a typical desktop board). */
const DEFAULT_BOARD_PX = 720;
/** Tile width plus gap; must match `.flap-board` in index.css. */
const TILE_PITCH_PX = 30;
const NARROW_TILE_PITCH_PX = 21;

export interface BoardCell {
  tile: Tile;
  shown: string;
  /** Position in the whole board, stable across re-wraps (a React key). */
  index: number;
}

export interface ReadingPiece {
  text: string;
  wordIndex: number | null;
}

export type BoardModel =
  | {
      mode: "board";
      rtl: boolean;
      size: "regular" | "narrow";
      rows: BoardCell[][];
      flipping: boolean;
      /** One tile per word (joined scripts) rather than one per character. */
      wordTiles: boolean;
    }
  | { mode: "reading"; rtl: boolean; size: "regular" | "narrow"; pieces: ReadingPiece[] };

/** Words and the exact text between them, so reading mode can light up one word. */
function toPieces(text: string, language: string): ReadingPiece[] {
  const pieces: ReadingPiece[] = [];
  let cursor = 0;
  toWords(text, language).forEach((word, wordIndex) => {
    if (word.start > cursor) pieces.push({ text: text.slice(cursor, word.start), wordIndex: null });
    pieces.push({ text: word.text, wordIndex });
    cursor = word.start + word.text.length;
  });
  if (cursor < text.length) pieces.push({ text: text.slice(cursor), wordIndex: null });
  return pieces;
}

function usesWordTiles(language: string): boolean {
  return WORD_TILE_LANGUAGES.has(language.toLowerCase().split(/[-_]/)[0] ?? "");
}

function columnsFor(width: number, language: string): number {
  // Word tiles have their own widths, so the browser wraps them (flex-wrap) instead.
  if (usesWordTiles(language)) return Number.POSITIVE_INFINITY;
  const pitch = width < NARROW_BOARD_PX ? NARROW_TILE_PITCH_PX : TILE_PITCH_PX;
  return Math.max(1, Math.floor(width / pitch));
}

/**
 * Everything the flip board shows: tiles in rows (or plain text when the result is too
 * long), what each tile displays right now, and the reading direction.
 */
export function useBoardModel(
  ref: RefObject<HTMLElement | null>,
  { text, language, animate }: { text: string; language: string; animate: boolean },
): BoardModel {
  const width = useBoardWidth(ref) || DEFAULT_BOARD_PX;
  const onBoard = fitsBoard(text, width);
  const columns = columnsFor(width, language);
  const tiles = useMemo(() => (onBoard ? toTiles(text, language) : []), [onBoard, text, language]);
  const rows = useMemo(() => layoutRows(tiles, columns), [tiles, columns]);
  // The cascade follows the tiles, not their rows: re-wrapping on resize must not replay it.
  const finals = useMemo(
    () => tiles.map((tile) => (tile.kind === "glyph" ? tile.text : " ")),
    [tiles],
  );
  const tileIndex = useMemo(() => new Map(tiles.map((tile, index) => [tile, index])), [tiles]);
  const pool = glyphPoolFor(language);
  const cascade = useFlipCascade(finals, {
    pool,
    animate: animate && onBoard,
    key: `${language}:${text}`,
  });
  const rtl = isRtl(language);
  const size = width < NARROW_BOARD_PX ? "narrow" : "regular";

  if (!onBoard) return { mode: "reading", rtl, size, pieces: toPieces(text, language) };
  const cells = rows.map((row) =>
    row.map((tile) => {
      const index = tileIndex.get(tile) ?? 0;
      return { tile, shown: cascade.shown[index] ?? tile.text, index };
    }),
  );
  return {
    mode: "board",
    rtl,
    size,
    rows: cells,
    flipping: !cascade.done,
    wordTiles: usesWordTiles(language),
  };
}
