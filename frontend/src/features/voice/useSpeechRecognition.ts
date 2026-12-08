import { useCallback, useEffect, useRef, useState } from "react";

import {
  getSpeechRecognition,
  type RecognitionResultEvent,
  type SpeechRecognitionLike,
} from "@/lib/speechRecognition";

/** What went wrong, in terms the UI can explain to a person. */
export type RecognitionProblem = "not-allowed" | "no-speech" | "language-not-supported" | "other";

export interface ListenOptions {
  /** Language to listen for, e.g. "fr" or "en-US". */
  language: string;
  /** Keep listening across pauses (dictation) or stop after one utterance (conversation). */
  continuous: boolean;
  onFinal: (text: string) => void;
  onProblem: (problem: RecognitionProblem) => void;
}

const PROBLEMS: Readonly<Record<string, RecognitionProblem>> = {
  "not-allowed": "not-allowed",
  "service-not-allowed": "not-allowed",
  "no-speech": "no-speech",
  "language-not-supported": "language-not-supported",
};

/** Final words and the still-changing (interim) words of one result event. */
function readResults(event: RecognitionResultEvent): { final: string; interim: string } {
  let final = "";
  let interim = "";
  for (let i = event.resultIndex; i < event.results.length; i += 1) {
    const result = event.results[i];
    const transcript = result?.[0]?.transcript ?? "";
    if (result?.isFinal) final += transcript;
    else interim += transcript;
  }
  return { final: final.trim(), interim: interim.trim() };
}

/**
 * Wire one session's events. A session that ends without final words still delivers the
 * last words it heard, or says nothing was heard, so the user is never left wondering.
 */
function watch(
  recognition: SpeechRecognitionLike,
  options: ListenOptions,
  isActive: () => boolean,
  session: { onInterim: (text: string) => void; finish: () => void },
): void {
  // Words still being recognised, and whether the session already gave an answer.
  let heard = "";
  let settled = false;
  recognition.onresult = (event) => {
    if (!isActive()) return;
    const { final, interim } = readResults(event);
    heard = interim;
    session.onInterim(interim);
    if (!final) return;
    settled = true;
    options.onFinal(final);
  };
  recognition.onerror = ({ error }) => {
    if (!isActive() || error === "aborted") return;
    settled = true;
    options.onProblem(PROBLEMS[error] ?? "other");
  };
  recognition.onend = () => {
    if (!isActive()) return;
    if (heard) options.onFinal(heard);
    else if (!settled) options.onProblem("no-speech");
    session.finish();
  };
}

/**
 * Speech-to-text with the browser's own recognition service. One session at a time:
 * starting again replaces the open one, and leaving the page aborts it.
 */
export function useSpeechRecognition() {
  const supported = getSpeechRecognition() !== null;
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState("");
  const active = useRef<SpeechRecognitionLike | null>(null);

  const finish = useCallback(() => {
    active.current = null;
    setListening(false);
    setInterim("");
  }, []);

  /** Stop now and drop anything not yet recognised. */
  const cancel = useCallback(() => {
    const recognition = active.current;
    finish();
    recognition?.abort();
  }, [finish]);

  /** Stop listening, but still deliver the words already heard. */
  const stop = useCallback(() => {
    active.current?.stop();
  }, []);

  const start = useCallback(
    (options: ListenOptions) => {
      const Recognition = getSpeechRecognition();
      if (!Recognition) return;
      cancel();
      const recognition = new Recognition();
      recognition.lang = options.language;
      recognition.continuous = options.continuous;
      recognition.interimResults = true;
      watch(recognition, options, () => active.current === recognition, {
        onInterim: setInterim,
        finish,
      });
      active.current = recognition;
      setListening(true);
      try {
        recognition.start();
      } catch {
        // Safari can refuse to start (e.g. a session still closing): never stay "listening".
        finish();
        options.onProblem("other");
      }
    },
    [cancel, finish],
  );

  useEffect(() => () => active.current?.abort(), []);

  return { supported, listening, interim, start, stop, cancel };
}
