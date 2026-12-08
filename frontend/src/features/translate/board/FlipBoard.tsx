import { useRef } from "react";

import { cn } from "@/lib/cn";

import { type BoardCell, type ReadingPiece, useBoardModel } from "./useBoardModel";

interface FlipBoardProps {
  text: string;
  language: string;
  /** Run the flip cascade (new results only; never for history or reduced motion). */
  animate: boolean;
  /** Word being spoken by Listen, lit like a subtitle. */
  highlightedWord: number | null;
}

interface BoardTileProps {
  cell: BoardCell;
  flipping: boolean;
  spoken: boolean;
  wordTile: boolean;
}

function BoardTile({ cell, flipping, spoken, wordTile }: BoardTileProps) {
  const { tile, shown } = cell;
  return (
    <span
      data-tile
      data-kind={tile.kind}
      data-wide={tile.wide}
      data-word-tile={wordTile}
      data-spoken={spoken}
      className="flap-tile"
    >
      <span key={shown} className={cn("flap-face", flipping && "animate-flap")}>
        {shown}
      </span>
    </span>
  );
}

function ReadingText({
  pieces,
  highlightedWord,
}: {
  pieces: ReadingPiece[];
  highlightedWord: number | null;
}) {
  return pieces.map((piece, i) =>
    piece.wordIndex === null ? (
      piece.text
    ) : (
      <span
        key={i}
        data-word={piece.wordIndex}
        data-spoken={piece.wordIndex === highlightedWord}
        className="reading-word"
      >
        {piece.text}
      </span>
    ),
  );
}

/**
 * The split-flap result display. Tiles are decoration for sighted users: the real
 * translation is always in the DOM as text (with its language and direction), so screen
 * readers, copy, find-in-page and browser translation all get the actual words.
 */
export function FlipBoard({ text, language, animate, highlightedWord }: FlipBoardProps) {
  const ref = useRef<HTMLDivElement>(null);
  const board = useBoardModel(ref, { text, language, animate });
  const dir = board.rtl ? "rtl" : "ltr";

  if (board.mode === "reading") {
    return (
      <div ref={ref} className="flap-board" data-size={board.size}>
        <p lang={language} dir={dir} className="reading-text">
          <ReadingText pieces={board.pieces} highlightedWord={highlightedWord} />
        </p>
      </div>
    );
  }
  return (
    <div ref={ref} className="flap-board" data-size={board.size}>
      <p lang={language} dir={dir} className="sr-only">
        {text}
      </p>
      <div aria-hidden="true" dir={dir} className="flap-rows">
        {board.rows.map((row, r) => (
          <div key={r} data-row className="flap-row">
            {row.map((cell) => (
              <BoardTile
                key={cell.index}
                cell={cell}
                flipping={board.flipping}
                wordTile={board.wordTiles}
                spoken={highlightedWord !== null && cell.tile.wordIndex === highlightedWord}
              />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
