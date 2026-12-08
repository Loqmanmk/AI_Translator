import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useReducer, useRef, useState } from "react";

import { ApiError } from "@/api/client";
import { queryKeys, translateText } from "@/api/queries";
import type { Language } from "@/api/schemas";
import {
  conversationReducer,
  INITIAL_STATE,
  latestFor,
  type Problem,
} from "@/features/conversation/conversationState";
import type { Side } from "@/features/conversation/useConversationLanguages";
import { useReadAloud } from "@/features/conversation/useReadAloud";
import {
  type RecognitionProblem,
  useSpeechRecognition,
} from "@/features/voice/useSpeechRecognition";

const NOT_HEARD = "I didn't catch that. Try again.";
const TRANSLATION_FAILED = "We couldn't translate that. Please try again.";
const VOICE_MESSAGES: Readonly<
  Record<Exclude<RecognitionProblem, "language-not-supported">, string>
> = {
  "not-allowed": "Allow the microphone to use voice input.",
  "no-speech": NOT_HEARD,
  other: "Voice input stopped. Try again.",
};

const otherSide = (side: Side): Side => (side === "a" ? "b" : "a");

interface ConversationOptions {
  /** Engine chosen in the header (null means automatic). */
  provider: string | null;
  languages: Record<Side, string>;
  available: readonly Language[] | undefined;
}

/**
 * Turn-taking between two people: one speaks (or types), the words are translated into
 * the other's language, shown on their side and read aloud to them. The app never
 * listens while it is speaking, so it cannot hear itself.
 */
export function useConversation({ provider, languages, available }: ConversationOptions) {
  const [state, dispatch] = useReducer(conversationReducer, INITIAL_STATE);
  const recognition = useSpeechRecognition();
  const voice = useReadAloud(languages);
  const queryClient = useQueryClient();
  const [listeningSide, setListeningSide] = useState<Side | null>(null);
  const [unheard, setUnheard] = useState<ReadonlySet<string>>(new Set());
  // Bumped by Start over, so a translation still on its way is dropped.
  const generation = useRef(0);
  const nameOf = (code: string) =>
    available?.find((language) => language.code === code)?.name ?? code;
  const report = (problem: Problem | null) => {
    dispatch({ type: "problem", problem });
  };

  // Leaving the conversation drops any translation still on its way (it must not speak).
  useEffect(
    () => () => {
      generation.current += 1;
    },
    [],
  );

  const send = (side: Side, words: string) => {
    if (state.pending) return;
    const text = words.trim();
    if (!text) {
      report({ side, message: NOT_HEARD, canRetry: false });
      return;
    }
    const target = otherSide(side);
    const turn = {
      from: side,
      original: text,
      sourceLang: languages[side],
      targetLang: languages[target],
    };
    const sentIn = generation.current;
    // Never listen while speaking: close any open mic before the reply is read aloud.
    if (recognition.listening) recognition.cancel();
    dispatch({ type: "sent", side, text });
    translateText({ text, source_lang: turn.sourceLang, target_lang: turn.targetLang, provider })
      .then((result) => {
        if (sentIn !== generation.current) return;
        const spoken = voice.readAloud(target, result.translated_text);
        dispatch({
          type: "translated",
          turn: { ...turn, translated: result.translated_text },
          spoken,
        });
        void queryClient.invalidateQueries({ queryKey: queryKeys.history });
      })
      .catch((error: unknown) => {
        if (sentIn !== generation.current) return;
        const message = error instanceof ApiError ? error.message : TRANSLATION_FAILED;
        dispatch({ type: "failed", problem: { side, message, canRetry: true } });
      });
  };

  const onVoiceProblem = (side: Side, problem: RecognitionProblem) => {
    if (problem !== "language-not-supported") {
      report({ side, message: VOICE_MESSAGES[problem], canRetry: false });
      return;
    }
    const language = languages[side];
    setUnheard((current) => new Set(current).add(language));
    const message = `Voice input isn't available for ${nameOf(language)} in this browser. Type instead.`;
    report({ side, message, canRetry: false });
  };

  const listen = (side: Side) => {
    if (state.pending || voice.reading) return;
    if (recognition.listening && listeningSide === side) {
      recognition.stop();
      return;
    }
    setListeningSide(side);
    report(null);
    recognition.start({
      language: languages[side],
      continuous: false,
      onFinal: (text) => {
        send(side, text);
      },
      onProblem: (problem) => {
        onVoiceProblem(side, problem);
      },
    });
  };

  const startOver = () => {
    generation.current += 1;
    recognition.cancel();
    voice.stopReading();
    dispatch({ type: "reset" });
  };

  return {
    turns: state.turns,
    latest: latestFor(state.turns),
    listening: recognition.listening ? listeningSide : null,
    interim: recognition.interim,
    pending: state.pending,
    problem: state.problem,
    reading: voice.reading,
    spokenWord: voice.spokenWord,
    noVoice: state.noVoice,
    voiceInput: recognition.supported,
    typedOnly: { a: unheard.has(languages.a), b: unheard.has(languages.b) },
    listen,
    send,
    retry: () => {
      if (state.lastSent) send(state.lastSent.side, state.lastSent.text);
    },
    stopReading: voice.stopReading,
    startOver,
  };
}
