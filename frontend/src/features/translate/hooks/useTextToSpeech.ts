import { useCallback, useEffect, useRef, useState } from "react";

import { toWords, wordIndexAt } from "@/features/translate/board/segment";

/** How long to wait for the voice to report word boundaries before estimating them. */
export const BOUNDARY_GRACE_MS = 600;
/** Rough speaking pace used when a voice reports no word boundaries. */
export const ESTIMATED_MS_PER_CHAR = 70;

function isSpeechSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    "speechSynthesis" in window &&
    typeof window.SpeechSynthesisUtterance === "function"
  );
}

/** Best voice for a language: exact match (zh-CN) first, then same primary language (zh). */
export function findVoice(
  voices: readonly SpeechSynthesisVoice[],
  language: string,
): SpeechSynthesisVoice | undefined {
  const normalize = (code: string) => code.toLowerCase().replace("_", "-");
  const wanted = normalize(language);
  const primary = wanted.split("-")[0];
  return (
    voices.find((voice) => normalize(voice.lang) === wanted) ??
    voices.find((voice) => normalize(voice.lang).split("-")[0] === primary)
  );
}

/**
 * Which word is being spoken right now, for the karaoke highlight. Uses the voice's own
 * word-boundary events; voices that send none (often network voices) get an estimated
 * rhythm based on word length instead, which real boundary events replace at once.
 */
function useSpokenWord() {
  const [spokenWord, setSpokenWord] = useState<number | null>(null);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  const clearTimers = useCallback(() => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
  }, []);

  const reset = useCallback(() => {
    clearTimers();
    setSpokenWord(null);
  }, [clearTimers]);

  /** Estimated word starts, measured from when speech began `elapsed` ms ago. */
  const estimate = useCallback((text: string, language: string, elapsed: number) => {
    let start = 0;
    toWords(text, language).forEach((word, index) => {
      const delay = start - elapsed;
      if (delay <= 0) setSpokenWord(index);
      else
        timers.current.push(
          setTimeout(() => {
            setSpokenWord(index);
          }, delay),
        );
      start += (word.text.length + 1) * ESTIMATED_MS_PER_CHAR;
    });
  }, []);

  const track = useCallback(
    (
      utterance: SpeechSynthesisUtterance,
      text: string,
      language: string,
      isCurrent: () => boolean,
    ) => {
      let heardBoundary = false;
      utterance.onstart = () => {
        if (!isCurrent()) return;
        const grace = setTimeout(() => {
          // The voice has been talking for the whole grace period: catch up with it.
          if (!heardBoundary && isCurrent()) estimate(text, language, BOUNDARY_GRACE_MS);
        }, BOUNDARY_GRACE_MS);
        timers.current.push(grace);
      };
      utterance.onboundary = (event) => {
        if (event.name !== "word" || !isCurrent()) return;
        heardBoundary = true;
        clearTimers();
        const index = wordIndexAt(text, language, event.charIndex);
        if (index !== null) setSpokenWord(index);
      };
    },
    [clearTimers, estimate],
  );

  useEffect(() => clearTimers, [clearTimers]);

  return { spokenWord, track, reset };
}

/**
 * Read text aloud with the browser's built-in voices (no backend needed).
 * Voices load asynchronously in some browsers, hence the `voiceschanged` listener.
 */
export function useTextToSpeech() {
  const supported = isSpeechSupported();
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [speaking, setSpeaking] = useState(false);
  const { spokenWord, track, reset } = useSpokenWord();
  // Cancelled utterances still fire end/error events; only the current one may change state.
  const current = useRef<SpeechSynthesisUtterance | null>(null);

  useEffect(() => {
    if (!supported) return;
    const synth = window.speechSynthesis;
    const updateVoices = () => {
      setVoices(synth.getVoices());
    };
    updateVoices();
    synth.addEventListener("voiceschanged", updateVoices);
    return () => {
      synth.removeEventListener("voiceschanged", updateVoices);
      synth.cancel();
    };
  }, [supported]);

  const canSpeak = useCallback(
    (language: string) => supported && findVoice(voices, language) !== undefined,
    [supported, voices],
  );

  const speak = useCallback(
    (text: string, language: string) => {
      const voice = findVoice(voices, language);
      if (!supported || !voice) return;
      const synth = window.speechSynthesis;
      synth.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.voice = voice;
      utterance.lang = voice.lang;
      const finish = () => {
        if (current.current !== utterance) return;
        current.current = null;
        setSpeaking(false);
        reset();
      };
      utterance.onend = finish;
      utterance.onerror = finish;
      reset();
      track(utterance, text, language, () => current.current === utterance);
      current.current = utterance;
      setSpeaking(true);
      synth.speak(utterance);
    },
    [supported, voices, reset, track],
  );

  const stop = useCallback(() => {
    current.current = null;
    if (supported) window.speechSynthesis.cancel();
    setSpeaking(false);
    reset();
  }, [supported, reset]);

  return { supported, speaking, spokenWord, canSpeak, speak, stop };
}
