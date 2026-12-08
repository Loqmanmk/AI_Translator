import { describe, expect, it } from "vitest";

import {
  fitsBoard,
  glyphPoolFor,
  isRtl,
  layoutRows,
  toTiles,
  toWords,
  wordIndexAt,
  type Tile,
} from "./segment";

const texts = (tiles: Tile[]) => tiles.map((t) => t.text);
const rowTexts = (rows: Tile[][]) => rows.map((r) => r.map((t) => t.text).join(""));

describe("toTiles", () => {
  it("makes one tile per grapheme for character languages", () => {
    expect(texts(toTiles("Où ?", "fr"))).toEqual(["O", "ù", " ", "?"]);
  });

  it("keeps grapheme clusters in one tile", () => {
    // Thumbs up with a skin tone, then "e" followed by a combining acute accent.
    expect(texts(toTiles("👍🏽é", "fr"))).toEqual(["👍🏽", "é"]);
  });

  it("makes one tile per word for joined scripts", () => {
    expect(toTiles("شكرًا لمساعدتك", "ar").filter((t) => t.kind === "glyph")).toHaveLength(2);
  });

  it("word tiles keep embedded Latin words", () => {
    expect(texts(toTiles("أحب NLLB كثيرًا", "ar"))).toEqual(["أحب", " ", "NLLB", " ", "كثيرًا"]);
    expect(isRtl("ar")).toBe(true);
    expect(isRtl("fr")).toBe(false);
  });

  it("splits Thai into word tiles even without spaces", () => {
    expect(toTiles("สวัสดีครับ", "th").filter((t) => t.kind === "glyph").length).toBeGreaterThan(1);
  });

  it("turns line breaks into break tiles", () => {
    expect(toTiles("a\nb", "en").map((t) => t.kind)).toEqual(["glyph", "break", "glyph"]);
  });

  it("marks Han, kana and Hangul tiles as wide", () => {
    expect(toTiles("你好", "zh-CN").every((t) => t.wide)).toBe(true);
    expect(toTiles("ab", "en").some((t) => t.wide)).toBe(false);
  });
});

describe("word numbering", () => {
  it("numbers words the same way as wordIndexAt", () => {
    const tiles = toTiles("Hola  mundo", "es");
    expect(tiles.find((t) => t.text === "m")?.wordIndex).toBe(1);
    expect(tiles.find((t) => t.kind === "space")?.wordIndex).toBeNull();
    expect(wordIndexAt("Hola  mundo", "es", 6)).toBe(1);
    expect(wordIndexAt("Hola  mundo", "es", 4)).toBeNull();
    expect(wordIndexAt("Hola  mundo", "es", 99)).toBeNull();
  });

  it("gives each word its offset in the text", () => {
    expect(toWords("Hola  mundo", "es")).toEqual([
      { text: "Hola", start: 0 },
      { text: "mundo", start: 6 },
    ]);
  });

  it("keeps punctuation with the preceding word in languages without spaces", () => {
    const words = toWords("你好。世界", "zh-CN");
    expect(words.map((w) => w.text).join("")).toBe("你好。世界");
    expect(words.some((w) => w.text === "。")).toBe(false);
  });
});

describe("layoutRows", () => {
  it("wraps at word boundaries and breaks over-long words", () => {
    expect(rowTexts(layoutRows(toTiles("ab cd efghij", "en"), 5))).toEqual(["ab cd", "efghi", "j"]);
  });

  it("starts a new row at line breaks and never starts a row with a space", () => {
    expect(rowTexts(layoutRows(toTiles("ab\ncd ef", "en"), 4))).toEqual(["ab", "cd", "ef"]);
  });

  it("counts wide tiles as 1.5 columns", () => {
    expect(layoutRows(toTiles("你好世界", "zh-CN"), 3).map((r) => r.length)).toEqual([2, 2]);
  });
});

describe("fitsBoard", () => {
  it.each([
    [160, 800, true],
    [161, 800, false],
    [80, 400, true],
    [81, 400, false],
  ])("with %i graphemes at %ipx is %s", (count, width, expected) => {
    expect(fitsBoard("a".repeat(count), width)).toBe(expected);
  });
});

describe("glyphPoolFor", () => {
  it("picks flip glyphs from the target script", () => {
    expect(glyphPoolFor("ko")).toMatch(/^[가-힣]+$/);
    expect(glyphPoolFor("fr")).toMatch(/^[A-Z]+$/i);
    expect(glyphPoolFor("ru")).toMatch(/^[Ѐ-ӿ]+$/);
  });
});
