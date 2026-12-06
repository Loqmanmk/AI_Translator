import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { findVoice, useTextToSpeech } from "@/features/translate/hooks/useTextToSpeech";

const voice = (lang: string) => ({ lang, name: lang }) as SpeechSynthesisVoice;

class FakeUtterance {
  voice: SpeechSynthesisVoice | null = null;
  lang = "";
  onend: (() => void) | null = null;
  onerror: (() => void) | null = null;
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
