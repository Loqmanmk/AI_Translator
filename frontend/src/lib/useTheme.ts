import { useCallback, useEffect, useState, useSyncExternalStore } from "react";

import { readStorage, writeStorage } from "@/lib/storage";

export type ThemePreference = "light" | "dark" | "system";

/** Must match the key read by public/theme-init.js (applied before first paint). */
export const THEME_STORAGE_KEY = "translator.theme";
export const THEME_ORDER: readonly ThemePreference[] = ["light", "dark", "system"];
const DARK_QUERY = "(prefers-color-scheme: dark)";

function isThemePreference(value: string | null): value is ThemePreference {
  return value === "light" || value === "dark" || value === "system";
}

function subscribeToSystemTheme(onChange: () => void): () => void {
  const query = window.matchMedia(DARK_QUERY);
  query.addEventListener("change", onChange);
  return () => {
    query.removeEventListener("change", onChange);
  };
}

function systemPrefersDark(): boolean {
  return window.matchMedia(DARK_QUERY).matches;
}

/** Light / dark / system theme, persisted and kept in sync with the OS setting. */
export function useTheme() {
  const [preference, setPreference] = useState<ThemePreference>(() => {
    const stored = readStorage(THEME_STORAGE_KEY);
    return isThemePreference(stored) ? stored : "system";
  });
  const systemDark = useSyncExternalStore(subscribeToSystemTheme, systemPrefersDark, () => false);
  const isDark = preference === "dark" || (preference === "system" && systemDark);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", isDark);
  }, [isDark]);

  useEffect(() => {
    writeStorage(THEME_STORAGE_KEY, preference);
  }, [preference]);

  const cycle = useCallback(() => {
    setPreference((current) => nextTheme(current));
  }, []);

  return { preference, isDark, cycle };
}

export function nextTheme(current: ThemePreference): ThemePreference {
  const index = THEME_ORDER.indexOf(current);
  return THEME_ORDER[(index + 1) % THEME_ORDER.length] ?? "system";
}
