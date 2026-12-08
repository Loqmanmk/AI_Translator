import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

import { json, LANGUAGES, lastPostBody, mockApi, translation } from "@/test/api";
import {
  installRecognition,
  installSpeechSynthesis,
  lastRecognition,
  lastUtterance,
} from "@/test/speech";

import { useConversation } from "./useConversation";
import { useConversationLanguages } from "./useConversationLanguages";

const REPLY = "Où avez-vous mal ?";
const PAIR = { a: "en", b: "fr" };

function wrapper({ children }: { children: ReactNode }) {
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

function renderConversation(
  translate: () => Response | Promise<Response> = () =>
    json(200, translation({ translated_text: REPLY })),
) {
  const fetchMock = mockApi({ "POST /translate": translate });
  const hook = renderHook(
    () => useConversation({ provider: null, languages: PAIR, available: LANGUAGES }),
    { wrapper },
  );
  return { ...hook, fetchMock };
}

const posts = (fetchMock: ReturnType<typeof mockApi>) =>
  fetchMock.mock.calls.filter(([, init]) => init?.method === "POST").length;

describe("useConversationLanguages", () => {
  it("seeds its own pair from Translate and keeps the sides distinct", () => {
    vi.spyOn(navigator, "language", "get").mockReturnValue("fr-FR");
    const { result } = renderHook(() =>
      useConversationLanguages(LANGUAGES, { source: "auto", target: "fr" }),
    );
    expect(result.current.a).toBe("fr");
    expect(result.current.b).toBe("en");
  });

  it("swaps the sides", () => {
    const { result } = renderHook(() =>
      useConversationLanguages(LANGUAGES, { source: "en", target: "de" }),
    );
    act(() => {
      result.current.swap();
    });
    expect([result.current.a, result.current.b]).toEqual(["de", "en"]);
  });
});

describe("useConversation", () => {
  it("translates a spoken turn and reads it to the other side", async () => {
    installRecognition();
    const synth = installSpeechSynthesis(["en-US", "fr-FR"]);
    const { result, fetchMock } = renderConversation();

    act(() => {
      result.current.listen("a");
    });
    expect(lastRecognition().lang).toBe("en");
    expect(lastRecognition().continuous).toBe(false);
    act(() => {
      lastRecognition().emitResult("Where does it hurt?", true);
    });

    await waitFor(() => {
      expect(result.current.turns).toHaveLength(1);
    });
    expect(lastPostBody(fetchMock)).toEqual({
      text: "Where does it hurt?",
      source_lang: "en",
      target_lang: "fr",
      provider: null,
    });
    expect(result.current.latest.b?.translated).toBe(REPLY);
    expect(result.current.latest.a).toBeUndefined();
    expect(lastUtterance(synth).lang).toBe("fr-FR");
    expect(result.current.reading).toBe("b");
  });

  it("mics stay closed while a translation is read aloud", async () => {
    const recognitions = installRecognition();
    const synth = installSpeechSynthesis(["en-US", "fr-FR"]);
    const { result } = renderConversation();
    act(() => {
      result.current.send("a", "Where does it hurt?");
    });
    await waitFor(() => {
      expect(result.current.reading).toBe("b");
    });

    act(() => {
      result.current.listen("b");
    });
    expect(recognitions).toHaveLength(0);

    act(() => {
      lastUtterance(synth).onend?.();
    });
    act(() => {
      result.current.listen("b");
    });
    expect(lastRecognition().lang).toBe("fr");
  });

  it("ignores empty recognition results", () => {
    installRecognition();
    const { result, fetchMock } = renderConversation();
    act(() => {
      result.current.send("a", "   ");
    });
    expect(posts(fetchMock)).toBe(0);
    expect(result.current.problem).toEqual({
      side: "a",
      message: "I didn't catch that. Try again.",
      canRetry: false,
    });
  });

  it("retries a failed turn once without duplicating it", async () => {
    let calls = 0;
    const { result, fetchMock } = renderConversation(() => {
      calls += 1;
      return calls === 1
        ? json(429, {
            error: { code: "rate_limited", message: "Too many requests. Wait a moment." },
          })
        : json(200, translation({ translated_text: REPLY }));
    });
    act(() => {
      result.current.send("a", "Where does it hurt?");
    });
    await waitFor(() => {
      expect(result.current.problem?.canRetry).toBe(true);
    });
    expect(result.current.problem?.side).toBe("a");
    expect(result.current.turns).toHaveLength(0);

    act(() => {
      result.current.retry();
    });
    await waitFor(() => {
      expect(result.current.turns).toHaveLength(1);
    });
    expect(posts(fetchMock)).toBe(2);
    expect(result.current.problem).toBeNull();
  });

  it("falls back to typing when the browser cannot hear a language", () => {
    installRecognition();
    const { result } = renderConversation();
    act(() => {
      result.current.listen("b");
    });
    act(() => {
      lastRecognition().emitError("language-not-supported");
    });
    expect(result.current.typedOnly.b).toBe(true);
    expect(result.current.problem?.message).toBe(
      "Voice input isn't available for French in this browser. Type instead.",
    );
  });

  it("notes when no voice can read the translation", async () => {
    const synth = installSpeechSynthesis(["en-US"]);
    const { result } = renderConversation();
    act(() => {
      result.current.send("a", "Where does it hurt?");
    });
    await waitFor(() => {
      expect(result.current.turns).toHaveLength(1);
    });
    expect(synth.speak).not.toHaveBeenCalled();
    expect(result.current.noVoice).toBe("b");
  });

  it("starts over", async () => {
    const { result } = renderConversation();
    act(() => {
      result.current.send("a", "Where does it hurt?");
    });
    await waitFor(() => {
      expect(result.current.turns).toHaveLength(1);
    });
    act(() => {
      result.current.startOver();
    });
    expect(result.current.turns).toHaveLength(0);
    expect(result.current.latest).toEqual({ a: undefined, b: undefined });
  });
});

describe("useConversation safety", () => {
  it("does not read a late translation aloud after leaving the conversation", async () => {
    const synth = installSpeechSynthesis(["en-US", "fr-FR"]);
    let answer: (response: Response) => void = () => undefined;
    const { result, unmount } = renderConversation(
      () =>
        new Promise<Response>((resolve) => {
          answer = resolve;
        }),
    );
    act(() => {
      result.current.send("a", "Where does it hurt?");
    });
    unmount();

    answer(json(200, translation({ translated_text: REPLY })));
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(synth.speak).not.toHaveBeenCalled();
  });

  it("closes an open mic before a translation is read aloud", async () => {
    installRecognition();
    installSpeechSynthesis(["en-US", "fr-FR"]);
    const { result } = renderConversation();
    act(() => {
      result.current.listen("a");
    });
    const open = lastRecognition();

    act(() => {
      result.current.send("b", "Bonjour");
    });

    expect(open.abort).toHaveBeenCalled();
    await waitFor(() => {
      expect(result.current.turns).toHaveLength(1);
    });
  });
});
