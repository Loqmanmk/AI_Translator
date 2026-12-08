import { useState } from "react";

import type { Side } from "@/features/conversation/useConversationLanguages";
import { useTextToSpeech } from "@/features/translate/hooks/useTextToSpeech";

/**
 * Reads each translation to the person it is for, in their language, and says which
 * side is being read (so its board can light the karaoke and the mics can stay closed).
 */
export function useReadAloud(languages: Record<Side, string>) {
  const speech = useTextToSpeech();
  const [side, setSide] = useState<Side | null>(null);

  /** Start reading; false when no voice on this device speaks that language. */
  const readAloud = (to: Side, text: string): boolean => {
    const language = languages[to];
    if (!speech.canSpeak(language)) return false;
    setSide(to);
    speech.speak(text, language);
    return true;
  };

  return {
    reading: speech.speaking ? side : null,
    spokenWord: speech.spokenWord,
    readAloud,
    stopReading: speech.stop,
  };
}
