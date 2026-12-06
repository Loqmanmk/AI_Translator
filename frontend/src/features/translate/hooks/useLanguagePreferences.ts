import { useEffect, useMemo, useState } from "react";
import { z } from "zod";

import type { Language } from "@/api/schemas";
import { readStorage, writeStorage } from "@/lib/storage";

export const AUTO_DETECT = "auto";
const STORAGE_KEY = "translator.languages";
const ENGLISH = "en";
/** Target for English-speaking browsers (translating English into English is pointless). */
const TARGET_FOR_ENGLISH_BROWSERS = "es";

const preferencesSchema = z.object({ source: z.string(), target: z.string() });
export type LanguagePreferences = z.infer<typeof preferencesSchema>;

function loadPreferences(): LanguagePreferences | null {
  try {
    const parsed = preferencesSchema.safeParse(JSON.parse(readStorage(STORAGE_KEY) ?? "null"));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/** Guess a useful target language from the browser locale (e.g. fr-FR → fr, zh-TW → zh-TW). */
export function browserTargetLanguage(locale: string): string {
  const [primary = ENGLISH, region = ""] = locale.toLowerCase().split("-");
  if (primary === "zh") {
    return ["tw", "hk", "mo"].includes(region) ? "zh-TW" : "zh-CN";
  }
  return primary === ENGLISH ? TARGET_FOR_ENGLISH_BROWSERS : primary;
}

/**
 * Source and target languages, remembered between visits. Stored codes that are not
 * (or no longer) offered fall back to sensible defaults once the list is known.
 */
export function useLanguagePreferences(available: readonly Language[] | undefined) {
  const [preferences, setPreferences] = useState<LanguagePreferences>(
    () =>
      loadPreferences() ?? {
        source: AUTO_DETECT,
        target: browserTargetLanguage(navigator.language),
      },
  );

  useEffect(() => {
    writeStorage(STORAGE_KEY, JSON.stringify(preferences));
  }, [preferences]);

  const codes = useMemo(() => new Set(available?.map((language) => language.code)), [available]);
  const isOffered = (code: string) => available === undefined || codes.has(code);
  const source =
    preferences.source === AUTO_DETECT || isOffered(preferences.source)
      ? preferences.source
      : AUTO_DETECT;
  const fallbackTarget = codes.has(ENGLISH) ? ENGLISH : (available?.[0]?.code ?? ENGLISH);
  const target = isOffered(preferences.target) ? preferences.target : fallbackTarget;

  return {
    source,
    target,
    setSource: (code: string) => {
      setPreferences((current) => ({ ...current, source: code }));
    },
    setTarget: (code: string) => {
      setPreferences((current) => ({ ...current, target: code }));
    },
    setBoth: setPreferences,
  };
}
