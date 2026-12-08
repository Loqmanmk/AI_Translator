import { useEffect, useMemo, useState } from "react";

export const FLIP_STEP_MS = 65;
export const MIN_FLIPS = 6;
export const MAX_FLIPS = 12;
export const TILE_STAGGER_MS = 28;
/** The whole board must be readable by then, however many tiles it has. */
export const MAX_CASCADE_MS = 1600;

const BLANK = " ";

interface TilePlan {
  final: string;
  start: number;
  /** Random glyphs shown before the final one; empty for spaces. */
  flips: string[];
}

interface Schedule {
  tiles: TilePlan[];
  end: number;
}

/** Small seeded generator: the same key always flips the same way, so rendering stays pure. */
function seededRandom(seed: string): () => number {
  let state = 2166136261;
  for (let i = 0; i < seed.length; i += 1) state = Math.imul(state ^ seed.charCodeAt(i), 16777619);
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function buildSchedule(finals: readonly string[], pool: string, key: string): Schedule {
  const random = seededRandom(key);
  const glyphs = Array.from(pool);
  // One extra step of headroom: the ticker runs in whole steps, so the last landing rounds up.
  const lastStartBudget = MAX_CASCADE_MS - (MAX_FLIPS + 1) * FLIP_STEP_MS;
  const stagger = Math.min(TILE_STAGGER_MS, lastStartBudget / Math.max(finals.length - 1, 1));
  const tiles = finals.map((final, index) => {
    const count =
      final === BLANK ? 0 : MIN_FLIPS + Math.floor(random() * (MAX_FLIPS - MIN_FLIPS + 1));
    const flips = Array.from(
      { length: count },
      () => glyphs[Math.floor(random() * glyphs.length)] ?? final,
    );
    return { final, start: index * stagger, flips };
  });
  const end = Math.max(0, ...tiles.map((tile) => tile.start + tile.flips.length * FLIP_STEP_MS));
  return { tiles, end };
}

function frameAt(tile: TilePlan, elapsed: number): string {
  if (tile.flips.length === 0) return tile.final;
  if (elapsed < tile.start) return BLANK;
  const step = Math.floor((elapsed - tile.start) / FLIP_STEP_MS);
  return tile.flips[step] ?? tile.final;
}

interface CascadeOptions {
  pool: string;
  animate: boolean;
  /** Changing the key restarts the cascade (a new translation). */
  key: string;
}

/**
 * Drives the split-flap reveal: each tile shuffles through random glyphs from the target
 * script, then lands on its final character. One ticker for the whole board keeps the
 * number of renders low even with 160 tiles.
 */
export function useFlipCascade(
  finals: readonly string[],
  { pool, animate, key }: CascadeOptions,
): { shown: string[]; done: boolean } {
  const schedule = useMemo(() => buildSchedule(finals, pool, key), [finals, pool, key]);
  const [clock, setClock] = useState({ key, tick: 0 });
  const tick = clock.key === key ? clock.tick : 0;

  useEffect(() => {
    if (!animate) return;
    let current = 0;
    let timer: ReturnType<typeof setTimeout>;
    const step = () => {
      current += 1;
      setClock({ key, tick: current });
      if (current * FLIP_STEP_MS < schedule.end) timer = setTimeout(step, FLIP_STEP_MS);
    };
    timer = setTimeout(step, FLIP_STEP_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [key, animate, schedule.end]);

  if (!animate) return { shown: [...finals], done: true };
  const elapsed = tick * FLIP_STEP_MS;
  return {
    shown: schedule.tiles.map((tile) => frameAt(tile, elapsed)),
    done: elapsed >= schedule.end,
  };
}
