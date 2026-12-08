import { useCallback, useEffect, useRef } from "react";

import { useToast } from "@/components/ui/toast-context";
import {
  type RecognitionProblem,
  useSpeechRecognition,
} from "@/features/voice/useSpeechRecognition";

/** What to tell the user when dictation cannot continue. */
export const DICTATION_MESSAGES: Readonly<Record<RecognitionProblem, string>> = {
  "not-allowed": "Allow the microphone to use voice input.",
  "no-speech": "I didn't catch that. Try again.",
  "language-not-supported": "Voice input isn't available for this language in this browser.",
  other: "Voice input stopped. Try again.",
};

/** Add dictated words after what is already there, with a single space between. */
export function appendWords(text: string, words: string): string {
  if (!text) return words;
  return /\s$/.test(text) ? `${text}${words}` : `${text} ${words}`;
}

interface DictationOptions {
  text: string;
  setText: (text: string) => void;
  /** Language to listen in (the From language, or the browser's own with Auto-detect). */
  language: string;
}

/**
 * Speak instead of typing: words are appended to the text box as they are recognised.
 * Never translates by itself; the user still presses Translate.
 */
export function useDictation({ text, setText, language }: DictationOptions) {
  const recognition = useSpeechRecognition();
  const toast = useToast();
  // Words arrive later; append them to the text as it is then, not as it was at the start.
  const latestText = useRef(text);
  useEffect(() => {
    latestText.current = text;
  }, [text]);

  const { listening, start, stop } = recognition;
  const toggle = useCallback(() => {
    if (listening) {
      stop();
      return;
    }
    start({
      language,
      continuous: true,
      onFinal: (words) => {
        const next = appendWords(latestText.current, words);
        latestText.current = next;
        setText(next);
      },
      onProblem: (problem) => {
        toast.show(DICTATION_MESSAGES[problem], "error");
      },
    });
  }, [listening, start, stop, language, setText, toast]);

  return {
    supported: recognition.supported,
    listening,
    interim: recognition.interim,
    toggle,
    cancel: recognition.cancel,
  };
}
