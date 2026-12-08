import { useEffect, useState } from "react";
import { z } from "zod";

import type { Language } from "@/api/schemas";
import { AUTO_DETECT } from "@/features/translate/hooks/useLanguagePreferences";
import { readStorage, writeStorage } from "@/lib/storage";

export type Side = "a" | "b";

const STORAGE_KEY = "translator.conversation";
const pairSchema = z.object({ a: z.string(), b: z.string() });
type Pair = z.infer<typeof pairSchema>;

function loadPair(): Pair | null {
  try {
    const parsed = pairSchema.safeParse(JSON.parse(readStorage(STORAGE_KEY) ?? "null"));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/** First pair: the Translate screen's (the browser's language stands in for Auto-detect). */
function seedPair(seed: { source: string; target: string }): Pair {
  const browser = navigator.language.split("-")[0] ?? "en";
  return { a: seed.source === AUTO_DETECT ? browser : seed.source, b: seed.target };
}

/** Two people never share a language: side B moves to the first other one offered. */
function distinct(pair: Pair, available: readonly Language[] | undefined): Pair {
  if (pair.a !== pair.b || !available) return pair;
  const other = available.find((language) => language.code !== pair.a)?.code ?? pair.b;
  return { a: pair.a, b: other };
}

/**
 * The conversation's own language pair, remembered between visits and independent of the
 * Translate screen (changing one never changes the other).
 */
export function useConversationLanguages(
  available: readonly Language[] | undefined,
  seed: { source: string; target: string },
) {
  const [pair, setPair] = useState<Pair>(() => loadPair() ?? seedPair(seed));

  useEffect(() => {
    writeStorage(STORAGE_KEY, JSON.stringify(pair));
  }, [pair]);

  const shown = distinct(pair, available);
  return {
    a: shown.a,
    b: shown.b,
    setLanguage: (side: Side, code: string) => {
      setPair((current) => {
        const other = side === "a" ? current.b : current.a;
        // Picking the other person's language swaps the two sides.
        if (code === other) return { a: current.b, b: current.a };
        return { ...current, [side]: code };
      });
    },
    swap: () => {
      setPair((current) => ({ a: current.b, b: current.a }));
    },
  };
}
