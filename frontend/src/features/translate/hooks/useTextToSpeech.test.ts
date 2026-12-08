import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  BOUNDARY_GRACE_MS,
  ESTIMATED_MS_PER_CHAR,
  findVoice,
  useTextToSpeech,
} from "@/features/translate/hooks/useTextToSpeech";

const voice = (lang: string) => ({ lang, name: lang }) as SpeechSynthesisVoice;

class FakeUtterance {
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

function installSpeech(voices: SpeechSynthesisVoice[]) {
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

describe("findVoice", () => {
  const voices = [voice("en-US"), voice("zh-TW"), voice("zh_CN"), voice("fr-FR")];

  it("prefers an exact language match", () => {
    expect(findVoice(voices, "zh-CN")?.lang).toBe("zh_CN");
  });

  it("falls back to the same primary language", () => {
    expect(findVoice(voices, "fr")?.lang).toBe("fr-FR");
  });

  it("returns undefined when no voice speaks the language", () => {
    expect(findVoice(voices, "ja")).toBeUndefined();
  });
});

describe("useTextToSpeech", () => {
  it("is unsupported without the Web Speech API", () => {
    const { result } = renderHook(() => useTextToSpeech());

    expect(result.current.supported).toBe(false);
    expect(result.current.canSpeak("en")).toBe(false);
  });

  it("speaks with a matching voice and tracks the speaking state", () => {
    const synth = installSpeech([voice("fr-FR")]);
    const { result } = renderHook(() => useTextToSpeech());

    expect(result.current.canSpeak("fr")).toBe(true);
    expect(result.current.canSpeak("ja")).toBe(false);

    act(() => {
      result.current.speak("Bonjour", "fr");
    });
    expect(result.current.speaking).toBe(true);
    const utterance = synth.speak.mock.calls[0]?.[0] as FakeUtterance;
    expect(utterance.text).toBe("Bonjour");
    expect(utterance.lang).toBe("fr-FR");

    act(() => {
      utterance.onend?.();
    });
    expect(result.current.speaking).toBe(false);
  });

  it("stops speaking on request", () => {
    const synth = installSpeech([voice("fr-FR")]);
    const { result } = renderHook(() => useTextToSpeech());
    act(() => {
      result.current.speak("Bonjour", "fr");
    });

    act(() => {
      result.current.stop();
    });

    expect(synth.cancel).toHaveBeenCalled();
    expect(result.current.speaking).toBe(false);
  });
});

describe("karaoke highlight", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  function startSpeaking(text: string) {
    const synth = installSpeech([voice("es-ES")]);
    const hook = renderHook(() => useTextToSpeech());
    act(() => {
      hook.result.current.speak(text, "es");
    });
    const utterance = synth.speak.mock.calls[0]?.[0] as FakeUtterance;
    act(() => {
      utterance.onstart?.();
    });
    return { result: hook.result, utterance };
  }

  const boundary = (utterance: FakeUtterance, charIndex: number) => {
    act(() => {
      utterance.onboundary?.({ name: "word", charIndex });
    });
  };
  const wait = (ms: number) => {
    act(() => {
      vi.advanceTimersByTime(ms);
    });
  };

  it("follows boundary events word by word", () => {
    const { result, utterance } = startSpeaking("Hola mundo");
    expect(result.current.spokenWord).toBeNull();
    boundary(utterance, 0);
    expect(result.current.spokenWord).toBe(0);
    boundary(utterance, 5);
    expect(result.current.spokenWord).toBe(1);
  });

  it("estimates the rhythm when the voice sends no boundary events", () => {
    const { result } = startSpeaking("Hola mundo de nuevo");
    const hola = ("Hola".length + 1) * ESTIMATED_MS_PER_CHAR;
    const mundo = ("mundo".length + 1) * ESTIMATED_MS_PER_CHAR;
    wait(BOUNDARY_GRACE_MS);
    // "Hola" was already spoken during the grace period: the estimate catches up.
    expect(result.current.spokenWord).toBe(1);
    wait(hola + mundo - BOUNDARY_GRACE_MS);
    expect(result.current.spokenWord).toBe(2);
  });

  it("real boundary events replace the estimate", () => {
    const { result, utterance } = startSpeaking("Hola mundo de nuevo");
    wait(BOUNDARY_GRACE_MS + 100);
    expect(result.current.spokenWord).toBe(1);
    boundary(utterance, 11);
    expect(result.current.spokenWord).toBe(2);
    wait(2000);
    expect(result.current.spokenWord).toBe(2);
  });

  it("ignores late events from a cancelled utterance", () => {
    const synth = installSpeech([voice("es-ES")]);
    const { result } = renderHook(() => useTextToSpeech());
    act(() => {
      result.current.speak("Hola mundo", "es");
    });
    const first = synth.speak.mock.calls[0]?.[0] as FakeUtterance;
    act(() => {
      result.current.speak("Adiós", "es");
    });
    act(() => {
      first.onstart?.();
      first.onboundary?.({ name: "word", charIndex: 5 });
    });
    wait(5000);
    expect(result.current.spokenWord).toBeNull();
  });

  it("stop clears the highlight", () => {
    const { result, utterance } = startSpeaking("Hola mundo");
    boundary(utterance, 5);
    act(() => {
      result.current.stop();
    });
    expect(result.current.spokenWord).toBeNull();
    wait(5000);
    expect(result.current.spokenWord).toBeNull();
  });

  it("the end of speech clears the highlight", () => {
    const { result, utterance } = startSpeaking("Hola mundo");
    boundary(utterance, 5);
    act(() => {
      utterance.onend?.();
    });
    expect(result.current.spokenWord).toBeNull();
    expect(result.current.speaking).toBe(false);
  });
});
