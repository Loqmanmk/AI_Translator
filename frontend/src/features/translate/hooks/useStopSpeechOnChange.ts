import { useEffect, useRef } from "react";

/**
 * Stop reading aloud when the result on screen changes (new translation, retry, restore,
 * clear). Otherwise the voice would keep reading the old text while the karaoke
 * highlight lit words of the new one.
 */
export function useStopSpeechOnChange(stop: () => void, shown: string): void {
  const previous = useRef(shown);

  useEffect(() => {
    if (previous.current === shown) return;
    previous.current = shown;
    stop();
  }, [shown, stop]);
}
