import { act, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { FlipBoard } from "./FlipBoard";
import { MAX_CASCADE_MS } from "./useFlipCascade";

type Callback = (entries: { contentRect: { width: number } }[]) => void;
const observers = new Set<Callback>();
let boardWidth = 800;

class FakeResizeObserver {
  private readonly callback: Callback;
  constructor(callback: Callback) {
    this.callback = callback;
  }
  observe() {
    observers.add(this.callback);
    this.callback([{ contentRect: { width: boardWidth } }]);
  }
  disconnect() {
    observers.delete(this.callback);
  }
}

function resizeBoardTo(width: number) {
  boardWidth = width;
  act(() => {
    observers.forEach((callback) => {
      callback([{ contentRect: { width } }]);
    });
  });
}

const tiles = () => Array.from(document.querySelectorAll<HTMLElement>("[data-tile]"));
const rows = () => Array.from(document.querySelectorAll<HTMLElement>("[data-row]"));
const tileText = () =>
  tiles()
    .map((tile) => tile.textContent)
    .join("")
    .replaceAll(" ", "");

describe("FlipBoard", () => {
  beforeEach(() => {
    observers.clear();
    boardWidth = 800;
    vi.stubGlobal("ResizeObserver", FakeResizeObserver);
  });

  it("shows short results as aria-hidden tiles and keeps the real text readable", () => {
    render(<FlipBoard text="Bonjour" language="fr" animate={false} highlightedWord={null} />);
    expect(screen.getByText("Bonjour")).toHaveAttribute("lang", "fr");
    expect(document.querySelector("[aria-hidden='true'] [data-tile]")).not.toBeNull();
    expect(tileText()).toBe("Bonjour");
  });

  it("uses reading mode above 160 graphemes", () => {
    const long = "a".repeat(161);
    render(<FlipBoard text={long} language="en" animate={false} highlightedWord={null} />);
    expect(tiles()).toHaveLength(0);
    expect(screen.getByText(long)).toBeVisible();
  });

  it("switches to reading mode sooner on a narrow board", () => {
    boardWidth = 400;
    render(
      <FlipBoard text={"b".repeat(81)} language="en" animate={false} highlightedWord={null} />,
    );
    expect(tiles()).toHaveLength(0);
  });

  it("lays Arabic out right to left with word tiles", () => {
    render(<FlipBoard text="شكرًا لمساعدتك" language="ar" animate={false} highlightedWord={null} />);
    expect(screen.getByText("شكرًا لمساعدتك")).toHaveAttribute("dir", "rtl");
    expect(document.querySelector("[aria-hidden='true']")).toHaveAttribute("dir", "rtl");
    expect(tiles().filter((tile) => tile.dataset.kind === "glyph")).toHaveLength(2);
  });

  it("highlights every tile of the spoken word", () => {
    render(<FlipBoard text="Bon jour" language="fr" animate={false} highlightedWord={1} />);
    const spoken = tiles().filter((tile) => tile.dataset.spoken === "true");
    expect(spoken.map((tile) => tile.textContent).join("")).toBe("jour");
  });

  it("highlights the spoken word in reading mode", () => {
    const long = `one two three ${"x".repeat(160)}`;
    render(<FlipBoard text={long} language="en" animate={false} highlightedWord={2} />);
    expect(document.querySelector("[data-word='2']")).toHaveAttribute("data-spoken", "true");
    expect(document.querySelector("[data-word='1']")).toHaveAttribute("data-spoken", "false");
  });

  it("reflows rows on resize without losing characters", () => {
    const text = "Pouvez-vous me dire où se trouve la pharmacie la plus proche ?";
    render(<FlipBoard text={text} language="fr" animate={false} highlightedWord={null} />);
    const before = rows().length;
    resizeBoardTo(500);
    expect(rows().length).toBeGreaterThan(before);
    expect(tileText()).toBe(text.replaceAll(" ", ""));
  });

  it("does not replay the cascade when the board is resized after it finished", () => {
    vi.useFakeTimers();
    render(<FlipBoard text="hello world foo" language="en" animate highlightedWord={null} />);
    act(() => {
      vi.advanceTimersByTime(MAX_CASCADE_MS);
    });
    expect(tileText()).toBe("helloworldfoo");
    resizeBoardTo(300);
    act(() => {
      vi.advanceTimersByTime(65);
    });
    expect(rows().length).toBeGreaterThan(1);
    expect(tileText()).toBe("helloworldfoo");
    vi.useRealTimers();
  });
});
