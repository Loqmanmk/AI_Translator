import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { usePrefersReducedMotion } from "@/lib/usePrefersReducedMotion";

import { MAX_CASCADE_MS, useFlipCascade } from "./useFlipCascade";

const POOL = "XYZ";
const FINALS = ["B", "O", " ", "N"];

function advance(ms: number) {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
}

describe("useFlipCascade", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("ends on the final text within the cascade limit", () => {
    const { result } = renderHook(() =>
      useFlipCascade(FINALS, { pool: POOL, animate: true, key: "a" }),
    );
    expect(result.current.done).toBe(false);
    advance(MAX_CASCADE_MS);
    expect(result.current.shown).toEqual(FINALS);
    expect(result.current.done).toBe(true);
  });

  it("shows random glyphs from the pool while flipping", () => {
    const { result } = renderHook(() =>
      useFlipCascade(FINALS, { pool: POOL, animate: true, key: "a" }),
    );
    advance(130);
    expect(result.current.shown).not.toEqual(FINALS);
    result.current.shown.forEach((glyph, i) => {
      expect([FINALS[i], " ", ...Array.from(POOL)]).toContain(glyph);
    });
  });

  it("never flips spaces", () => {
    const { result } = renderHook(() =>
      useFlipCascade(FINALS, { pool: POOL, animate: true, key: "a" }),
    );
    for (let elapsed = 0; elapsed < MAX_CASCADE_MS; elapsed += 65) {
      expect(result.current.shown[2]).toBe(" ");
      advance(65);
    }
  });

  it("shows the final text at once when animate is false", () => {
    const { result } = renderHook(() =>
      useFlipCascade(FINALS, { pool: POOL, animate: false, key: "a" }),
    );
    expect(result.current.shown).toEqual(FINALS);
    expect(result.current.done).toBe(true);
  });

  it("finishes long boards within the same limit", () => {
    const finals = Array.from({ length: 160 }, () => "A");
    const { result } = renderHook(() =>
      useFlipCascade(finals, { pool: POOL, animate: true, key: "a" }),
    );
    advance(MAX_CASCADE_MS);
    expect(result.current.done).toBe(true);
    expect(result.current.shown).toEqual(finals);
  });

  it("restarts cleanly when the result changes mid-cascade", () => {
    const { result, rerender } = renderHook(
      ({ finals, key }) => useFlipCascade(finals, { pool: POOL, animate: true, key }),
      { initialProps: { finals: FINALS, key: "a" } },
    );
    advance(300);
    const next = ["S", "I"];
    rerender({ finals: next, key: "b" });
    expect(result.current.done).toBe(false);
    advance(MAX_CASCADE_MS);
    expect(result.current.shown).toEqual(next);
  });
});

describe("usePrefersReducedMotion", () => {
  it("follows the media query", () => {
    vi.stubGlobal(
      "matchMedia",
      vi.fn((query: string) => ({
        matches: query.includes("reduce"),
        media: query,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      })),
    );
    const { result } = renderHook(() => usePrefersReducedMotion());
    expect(result.current).toBe(true);
  });

  it("is false when the user has not asked for less motion", () => {
    const { result } = renderHook(() => usePrefersReducedMotion());
    expect(result.current).toBe(false);
  });
});
