/**
 * The browser's speech-to-text (Web Speech API). TypeScript ships no types for it, and
 * Chrome/Edge/Safari expose it under different names, so the app reaches it only here.
 */

export interface RecognitionAlternative {
  transcript: string;
}

export interface RecognitionResult {
  readonly isFinal: boolean;
  readonly length: number;
  readonly [index: number]: RecognitionAlternative | undefined;
}

export interface RecognitionResultEvent {
  resultIndex: number;
  results: { readonly length: number; readonly [index: number]: RecognitionResult | undefined };
}

export interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: RecognitionResultEvent) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

type RecognitionConstructor = new () => SpeechRecognitionLike;

interface WindowWithRecognition {
  SpeechRecognition?: RecognitionConstructor;
  webkitSpeechRecognition?: RecognitionConstructor;
}

/** The recognition constructor, or null where the browser has none (e.g. Firefox). */
export function getSpeechRecognition(): RecognitionConstructor | null {
  if (typeof window === "undefined") return null;
  const candidate = window as unknown as WindowWithRecognition;
  return candidate.SpeechRecognition ?? candidate.webkitSpeechRecognition ?? null;
}
