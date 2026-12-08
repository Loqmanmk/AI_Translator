import { vi } from "vitest";

import type { RecognitionResultEvent } from "@/lib/speechRecognition";

/** Stand-in for the browser's SpeechRecognition: tests drive its events by hand. */
export class FakeRecognition {
  static instances: FakeRecognition[] = [];
  /** Make the next start() throw, as Safari does when it refuses to start. */
  static refuseToStart = false;
  lang = "";
  continuous = false;
  interimResults = false;
  onresult: ((event: RecognitionResultEvent) => void) | null = null;
  onerror: ((event: { error: string }) => void) | null = null;
  onend: (() => void) | null = null;
  start = vi.fn(() => {
    if (FakeRecognition.refuseToStart) throw new Error("InvalidStateError");
  });
  stop = vi.fn(() => {
    this.onend?.();
  });
  abort = vi.fn(() => {
    this.onend?.();
  });

  constructor() {
    FakeRecognition.instances.push(this);
  }

  emitResult(text: string, isFinal: boolean) {
    const result = Object.assign([{ transcript: text }], { isFinal });
    this.onresult?.({ resultIndex: 0, results: [result] });
  }

  emitError(code: string) {
    this.onerror?.({ error: code });
  }

  emitEnd() {
    this.onend?.();
  }
}

/** Install the fake recognition API; returns the live list of created instances. */
export function installRecognition(): FakeRecognition[] {
  FakeRecognition.instances = [];
  FakeRecognition.refuseToStart = false;
  vi.stubGlobal("SpeechRecognition", FakeRecognition);
  return FakeRecognition.instances;
}

export function lastRecognition(): FakeRecognition {
  const instance = FakeRecognition.instances.at(-1);
  if (!instance) throw new Error("No recognition was started");
  return instance;
}

/** Stand-in for SpeechSynthesisUtterance with every event the app listens to. */
export class FakeUtterance {
  voice: SpeechSynthesisVoice | null = null;
  lang = "";
  onend: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onstart: (() => void) | null = null;
  onboundary: ((event: { name: string; charIndex: number }) => void) | null = null;
  readonly text: string;
  constructor(text: string) {
    this.text = text;
  }
}

/** Install a fake speechSynthesis with voices for the given language tags. */
export function installSpeechSynthesis(languages: string[]) {
  const voices = languages.map((lang) => ({ lang, name: lang }) as SpeechSynthesisVoice);
  const synth = {
    getVoices: vi.fn(() => voices),
    speak: vi.fn(),
    cancel: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  };
  vi.stubGlobal("speechSynthesis", synth);
  vi.stubGlobal("SpeechSynthesisUtterance", FakeUtterance);
  return synth;
}

export function lastUtterance(synth: ReturnType<typeof installSpeechSynthesis>): FakeUtterance {
  const utterance = synth.speak.mock.calls.at(-1)?.[0] as FakeUtterance | undefined;
  if (!utterance) throw new Error("Nothing was spoken");
  return utterance;
}
