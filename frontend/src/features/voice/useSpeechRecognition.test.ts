import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { FakeRecognition, installRecognition, lastRecognition } from "@/test/speech";

import { type ListenOptions, useSpeechRecognition } from "./useSpeechRecognition";

function options(overrides: Partial<ListenOptions> = {}): ListenOptions {
  return { language: "fr", continuous: true, onFinal: vi.fn(), onProblem: vi.fn(), ...overrides };
}

describe("useSpeechRecognition", () => {
  it("is unsupported without a recognition API", () => {
    const { result } = renderHook(() => useSpeechRecognition());
    expect(result.current.supported).toBe(false);
    act(() => {
      result.current.start(options());
    });
    expect(result.current.listening).toBe(false);
  });

  it("listens in the requested language and reports final words", () => {
    installRecognition();
    const listen = options();
    const { result } = renderHook(() => useSpeechRecognition());
    act(() => {
      result.current.start(listen);
    });
    const recognition = lastRecognition();
    expect(recognition.lang).toBe("fr");
    expect(recognition.continuous).toBe(true);
    expect(recognition.start).toHaveBeenCalled();
    expect(result.current.listening).toBe(true);

    act(() => {
      recognition.emitResult("bonj", false);
    });
    expect(result.current.interim).toBe("bonj");
    act(() => {
      recognition.emitResult("bonjour", true);
    });
    expect(listen.onFinal).toHaveBeenCalledWith("bonjour");
    expect(result.current.interim).toBe("");
  });

  it("maps browser errors to problems and ignores aborts", () => {
    installRecognition();
    const listen = options();
    const { result } = renderHook(() => useSpeechRecognition());
    act(() => {
      result.current.start(listen);
    });
    const recognition = lastRecognition();
    const cases: [string, string][] = [
      ["not-allowed", "not-allowed"],
      ["service-not-allowed", "not-allowed"],
      ["no-speech", "no-speech"],
      ["language-not-supported", "language-not-supported"],
      ["network", "other"],
    ];
    for (const [code, problem] of cases) {
      act(() => {
        recognition.emitError(code);
      });
      expect(listen.onProblem).toHaveBeenLastCalledWith(problem);
    }
    vi.mocked(listen.onProblem).mockClear();
    act(() => {
      recognition.emitError("aborted");
    });
    expect(listen.onProblem).not.toHaveBeenCalled();
  });

  it("stops gracefully on stop and aborts on cancel and unmount", () => {
    installRecognition();
    const { result, unmount } = renderHook(() => useSpeechRecognition());
    act(() => {
      result.current.start(options());
    });
    act(() => {
      result.current.stop();
    });
    expect(lastRecognition().stop).toHaveBeenCalled();
    expect(result.current.listening).toBe(false);

    act(() => {
      result.current.start(options());
    });
    act(() => {
      result.current.cancel();
    });
    expect(lastRecognition().abort).toHaveBeenCalled();
    expect(result.current.listening).toBe(false);

    act(() => {
      result.current.start(options());
    });
    const open = lastRecognition();
    unmount();
    expect(open.abort).toHaveBeenCalled();
  });
});

describe("useSpeechRecognition endings", () => {
  it("delivers interim words when the session ends without a final result", () => {
    installRecognition();
    const listen = options();
    const { result } = renderHook(() => useSpeechRecognition());
    act(() => {
      result.current.start(listen);
    });
    act(() => {
      lastRecognition().emitResult("hello", false);
      lastRecognition().emitEnd();
    });
    expect(listen.onFinal).toHaveBeenCalledWith("hello");
    expect(listen.onProblem).not.toHaveBeenCalled();
  });

  it("reports that nothing was heard when a session ends empty", () => {
    installRecognition();
    const listen = options();
    const { result } = renderHook(() => useSpeechRecognition());
    act(() => {
      result.current.start(listen);
    });
    act(() => {
      lastRecognition().emitEnd();
    });
    expect(listen.onProblem).toHaveBeenCalledWith("no-speech");
  });

  it("reports one problem, not two, when an error ends the session", () => {
    installRecognition();
    const listen = options();
    const { result } = renderHook(() => useSpeechRecognition());
    act(() => {
      result.current.start(listen);
    });
    act(() => {
      lastRecognition().emitError("not-allowed");
      lastRecognition().emitEnd();
    });
    expect(listen.onProblem).toHaveBeenCalledTimes(1);
  });

  it("does not stay stuck listening when the browser refuses to start", () => {
    installRecognition();
    const listen = options();
    const { result } = renderHook(() => useSpeechRecognition());
    FakeRecognition.refuseToStart = true;
    act(() => {
      result.current.start(listen);
    });
    expect(result.current.listening).toBe(false);
    expect(listen.onProblem).toHaveBeenCalledWith("other");
  });
});
