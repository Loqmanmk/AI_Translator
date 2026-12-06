import { useCallback, useEffect, useState } from "react";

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
 * Read text aloud with the browser's built-in voices (no backend needed).
 * Voices load asynchronously in some browsers, hence the `voiceschanged` listener.
 */
export function useTextToSpeech() {
  const supported = isSpeechSupported();
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [speaking, setSpeaking] = useState(false);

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
      utterance.onend = () => {
        setSpeaking(false);
      };
      utterance.onerror = () => {
        setSpeaking(false);
      };
      setSpeaking(true);
      synth.speak(utterance);
    },
    [supported, voices],
  );

  const stop = useCallback(() => {
    if (supported) window.speechSynthesis.cancel();
    setSpeaking(false);
  }, [supported]);

  return { supported, speaking, canSpeak, speak, stop };
}
