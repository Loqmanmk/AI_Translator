import { useEffect, useState } from "react";
import { z } from "zod";

import { readStorage, writeStorage } from "@/lib/storage";

const STORAGE_KEY = "translator.mode";
const modeSchema = z.enum(["translate", "conversation"]);
export type Mode = z.infer<typeof modeSchema>;

function loadMode(): Mode {
  const parsed = modeSchema.safeParse(readStorage(STORAGE_KEY));
  return parsed.success ? parsed.data : "translate";
}

/** Translate or Conversation, remembered between visits. */
export function useModePreference(): { mode: Mode; setMode: (mode: Mode) => void } {
  const [mode, setMode] = useState<Mode>(loadMode);

  useEffect(() => {
    writeStorage(STORAGE_KEY, mode);
  }, [mode]);

  return { mode, setMode };
}
