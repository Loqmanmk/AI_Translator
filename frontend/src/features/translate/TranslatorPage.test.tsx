import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { TranslatorPage } from "@/features/translate/TranslatorPage";
import { json, LANGUAGES, lastPostBody, mockApi, PROVIDERS, translation } from "@/test/api";
import { installRecognition, installSpeechSynthesis, lastRecognition } from "@/test/speech";
import { renderWithProviders } from "@/test/render";

function setup(translate = () => json(200, translation())) {
  const fetchMock = mockApi({
    "GET /languages": () => json(200, LANGUAGES),
    "GET /providers": () => json(200, PROVIDERS),
    "GET /history": () => json(200, []),
    "POST /translate": translate,
  });
  const user = userEvent.setup();
  renderWithProviders(<TranslatorPage />);
  return { fetchMock, user };
}

async function chooseTarget(user: ReturnType<typeof userEvent.setup>, name: string) {
  await user.selectOptions(await screen.findByLabelText("To"), name);
}

const textBox = () => screen.getByRole("textbox", { name: "Text to translate" });
const translateButton = () => screen.getByRole("button", { name: /translate/i });
const resultRegion = () => screen.getByRole("region", { name: "Translation" });

describe("TranslatorPage", () => {
  it("lists languages with auto-detect as the default source", async () => {
    setup();

    const from = await screen.findByLabelText("From");
    expect(from).toHaveValue("auto");
    expect(within(from).getByRole("option", { name: "Auto-detect" })).toBeInTheDocument();
    expect(
      within(screen.getByLabelText("To")).getByRole("option", { name: "French" }),
    ).toBeInTheDocument();
  });

  it("shows the empty state and only enables Translate once there is text", async () => {
    const { user } = setup();

    expect(
      await within(resultRegion()).findByText("Your translation will appear here."),
    ).toBeInTheDocument();
    expect(translateButton()).toBeDisabled();

    await user.type(textBox(), "Hello");

    expect(screen.getByText("5 / 5,000")).toBeInTheDocument();
    expect(translateButton()).toBeEnabled();
  });

  it("translates with auto-detect and shows the detected language", async () => {
    const { user, fetchMock } = setup(() =>
      json(200, translation({ translated_text: "Bonjour", detected_source_lang: "en" })),
    );
    await chooseTarget(user, "French");
    await user.type(textBox(), "Hello");

    await user.click(translateButton());

    expect(await within(resultRegion()).findByText("Bonjour")).toHaveAttribute("lang", "fr");
    expect(screen.getByText("Detected: English")).toBeInTheDocument();
    expect(resultRegion()).toHaveTextContent("MyMemory · 120 ms");
    expect(lastPostBody(fetchMock)).toEqual({
      text: "Hello",
      source_lang: null,
      target_lang: "fr",
      provider: null,
    });
  });

  it("lists engines and disables one that is still loading", async () => {
    setup();

    const engine = await screen.findByLabelText("Engine");
    expect(engine).toHaveValue("");
    expect(
      await within(engine).findByRole("option", { name: "NLLB · runs locally (loading…)" }),
    ).toBeDisabled();
    expect(within(engine).getByRole("option", { name: "MyMemory" })).toBeEnabled();
  });

  it("sends the chosen engine and remembers it", async () => {
    const { user, fetchMock } = setup();
    await within(await screen.findByLabelText("Engine")).findByRole("option", {
      name: "MyMemory",
    });
    await user.selectOptions(screen.getByLabelText("Engine"), "MyMemory");
    await chooseTarget(user, "French");
    await user.type(textBox(), "Hello");

    await user.click(translateButton());
    await screen.findByText("Bonjour le monde");

    expect(lastPostBody(fetchMock)).toMatchObject({ provider: "mymemory" });
    expect(window.localStorage.getItem("translator.provider")).toBe("mymemory");
  });

  it("translates with Ctrl+Enter", async () => {
    const { user } = setup();
    await chooseTarget(user, "French");
    await user.type(textBox(), "Hello world");

    await user.keyboard("{Control>}{Enter}{/Control}");

    expect(await screen.findByText("Bonjour le monde")).toBeInTheDocument();
  });

  it("blocks text over the limit and explains why", async () => {
    const { user } = setup();
    await screen.findByLabelText("To");
    await user.click(textBox());

    await user.paste("a".repeat(5001));

    expect(screen.getByText(/1 character over the limit/)).toBeInTheDocument();
    expect(textBox()).toHaveAttribute("aria-invalid", "true");
    expect(translateButton()).toBeDisabled();
  });

  it("counts an emoji as one character, like the server", async () => {
    const { user } = setup();
    await screen.findByLabelText("To");
    await user.click(textBox());

    await user.paste("hi 😀");

    expect(screen.getByText("4 / 5,000")).toBeInTheDocument();
  });

  it("shows the API's friendly error and recovers with Try again", async () => {
    let calls = 0;
    const { user } = setup(() => {
      calls += 1;
      return calls === 1
        ? json(503, {
            error: {
              code: "provider_unavailable",
              message: "Translation is unavailable right now.",
            },
          })
        : json(200, translation({ translated_text: "Salut" }));
    });
    await chooseTarget(user, "French");
    await user.type(textBox(), "Hi");
    await user.click(translateButton());

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Translation is unavailable right now.",
    );
    await user.click(screen.getByRole("button", { name: "Try again" }));

    expect(await screen.findByText("Salut")).toBeInTheDocument();
  });

  it("swaps languages and moves the translation into the input", async () => {
    const { user } = setup(() =>
      json(200, translation({ translated_text: "Bonjour", detected_source_lang: "en" })),
    );
    await chooseTarget(user, "French");
    const swap = screen.getByRole("button", { name: /swap languages/i });
    expect(swap).toBeDisabled(); // nothing detected yet
    await user.type(textBox(), "Hello");
    await user.click(translateButton());
    await screen.findByText("Bonjour");

    await user.click(screen.getByRole("button", { name: "Swap languages" }));

    expect(screen.getByLabelText("From")).toHaveValue("fr");
    expect(screen.getByLabelText("To")).toHaveValue("en");
    expect(textBox()).toHaveValue("Bonjour");
  });

  it("copies the translation and confirms with a toast", async () => {
    const { user } = setup();
    await chooseTarget(user, "French");
    await user.type(textBox(), "Hello world");
    await user.click(translateButton());
    await screen.findByText("Bonjour le monde");

    await user.click(screen.getByRole("button", { name: "Copy translation" }));

    expect(await screen.findByText("Copied!")).toBeInTheDocument();
    expect(await navigator.clipboard.readText()).toBe("Bonjour le monde");
  });

  it("disables Listen with a reason when the browser cannot speak", async () => {
    const { user } = setup();
    await chooseTarget(user, "French");
    await user.type(textBox(), "Hello");
    await user.click(translateButton());
    await screen.findByText("Bonjour le monde");

    expect(
      screen.getByRole("button", { name: "Listening isn't supported in this browser" }),
    ).toBeDisabled();
  });

  it("clears the text and the result", async () => {
    const { user } = setup();
    await chooseTarget(user, "French");
    await user.type(textBox(), "Hello");
    await user.click(translateButton());
    await screen.findByText("Bonjour le monde");

    await user.click(screen.getByRole("button", { name: "Clear text" }));

    expect(textBox()).toHaveValue("");
    expect(screen.getByText("Your translation will appear here.")).toBeInTheDocument();
  });

  it("remembers the chosen languages", async () => {
    const { user } = setup();
    await chooseTarget(user, "German");

    await waitFor(() => {
      expect(JSON.parse(window.localStorage.getItem("translator.languages") ?? "{}")).toEqual({
        source: "auto",
        target: "de",
      });
    });
  });

  it("offers a retry when languages cannot be loaded", async () => {
    let calls = 0;
    mockApi({
      "GET /languages": () => {
        calls += 1;
        return calls === 1 ? json(500, {}) : json(200, LANGUAGES);
      },
      "GET /history": () => json(200, []),
    });
    const user = userEvent.setup();
    renderWithProviders(<TranslatorPage />);

    expect(await screen.findByText("We couldn't load the list of languages.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Try again" }));

    expect(await screen.findByLabelText("To")).toBeInTheDocument();
  });

  it("explains when the browser is offline and blocks translating", async () => {
    Object.defineProperty(navigator, "onLine", { configurable: true, value: false });
    try {
      const { user } = setup();
      await screen.findByLabelText("To");
      await user.type(textBox(), "Hello");

      expect(screen.getByText(/You're offline/)).toBeInTheDocument();
      expect(translateButton()).toBeDisabled();
    } finally {
      Object.defineProperty(navigator, "onLine", { configurable: true, value: true });
    }
  });
});

describe("TranslatorPage board", () => {
  const tilesIn = (element: HTMLElement) =>
    Array.from(element.querySelectorAll<HTMLElement>("[data-tile]"));

  it("shows the translation on the board and keeps the real text for assistive tech", async () => {
    const { user } = setup(() => json(200, translation({ translated_text: "Bonjour" })));
    await chooseTarget(user, "French");
    await user.type(textBox(), "Hello");

    await user.click(translateButton());

    expect(await within(resultRegion()).findByText("Bonjour")).toHaveAttribute("lang", "fr");
    expect(tilesIn(resultRegion()).length).toBeGreaterThan(0);
    expect(resultRegion().querySelector("[aria-hidden='true'] [data-tile]")).not.toBeNull();
  });

  it("does not run the cascade for a result restored from history", async () => {
    mockApi({
      "GET /languages": () => json(200, LANGUAGES),
      "GET /providers": () => json(200, PROVIDERS),
      "GET /history": () =>
        json(200, [
          {
            id: 1,
            created_at: new Date().toISOString(),
            text: "Good night",
            translated_text: "Gute Nacht",
            source_lang: "en",
            detected_source_lang: null,
            target_lang: "de",
            provider: "mymemory",
          },
        ]),
    });
    const user = userEvent.setup();
    renderWithProviders(<TranslatorPage />);

    await user.click(await screen.findByRole("button", { name: "Restore: Good night" }));

    const shown = tilesIn(resultRegion())
      .map((tile) => tile.textContent)
      .join("");
    expect(shown.replaceAll(" ", "")).toBe("GuteNacht");
  });

  it("shows the route as tiles that follow the language choice", async () => {
    const { user } = setup();
    await chooseTarget(user, "German");

    const routeTo = () => document.querySelector("[data-route-to]");
    await waitFor(
      () => {
        expect(routeTo()).toHaveTextContent("DE");
        expect(document.querySelector("[data-route-from]")).toHaveTextContent("AUTO");
      },
      { timeout: 2500 },
    );
    expect(routeTo()?.closest("[aria-hidden='true']")).not.toBeNull();
  });
});

describe("TranslatorPage listening", () => {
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

  it("stops listening when a new translation replaces the one being read", async () => {
    const synth = {
      getVoices: vi.fn(() => [{ lang: "fr-FR", name: "fr" } as SpeechSynthesisVoice]),
      speak: vi.fn(),
      cancel: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    };
    vi.stubGlobal("speechSynthesis", synth);
    vi.stubGlobal("SpeechSynthesisUtterance", FakeUtterance);
    let reply = "Bonjour le monde";
    const { user } = setup(() => json(200, translation({ translated_text: reply })));
    await chooseTarget(user, "French");
    await user.type(textBox(), "Hello world");
    await user.click(translateButton());
    await within(resultRegion()).findByText("Bonjour le monde");

    await user.click(screen.getByRole("button", { name: "Listen" }));
    const utterance = synth.speak.mock.calls[0]?.[0] as FakeUtterance;
    act(() => {
      utterance.onstart?.();
      utterance.onboundary?.({ name: "word", charIndex: 8 });
    });
    expect(resultRegion().querySelector("[data-spoken='true']")).not.toBeNull();

    reply = "Salut tout le monde";
    await user.click(translateButton());
    await within(resultRegion()).findByText("Salut tout le monde");

    expect(resultRegion().querySelector("[data-spoken='true']")).toBeNull();
    expect(screen.getByRole("button", { name: "Listen" })).toBeInTheDocument();
  });
});

describe("dictation", () => {
  it("appends dictated words to existing text", async () => {
    installRecognition();
    const { user } = setup();
    await user.type(textBox(), "Hello");

    await user.click(screen.getByRole("button", { name: "Start dictation" }));
    const recognition = lastRecognition();
    expect(recognition.lang).toBe(navigator.language);
    act(() => {
      recognition.emitResult("my friend", true);
    });

    expect(textBox()).toHaveValue("Hello my friend");
    expect(screen.getByRole("button", { name: "Stop dictation" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    act(() => {
      recognition.emitEnd();
    });
    expect(screen.getByRole("button", { name: "Start dictation" })).toBeInTheDocument();
  });

  it("listens in the From language when one is chosen", async () => {
    installRecognition();
    const { user } = setup();
    await user.selectOptions(await screen.findByLabelText("From"), "French");

    await user.click(screen.getByRole("button", { name: "Start dictation" }));

    expect(lastRecognition().lang).toBe("fr");
  });

  it("disables dictation with a reason when the browser has no voice input", () => {
    setup();
    expect(
      screen.getByRole("button", { name: "Voice input isn't available in this browser" }),
    ).toBeDisabled();
  });

  it("asks for the microphone when permission is refused", async () => {
    installRecognition();
    const { user } = setup();
    await user.click(screen.getByRole("button", { name: "Start dictation" }));

    act(() => {
      lastRecognition().emitError("not-allowed");
    });

    expect(await screen.findByText("Allow the microphone to use voice input.")).toBeInTheDocument();
  });

  it("stops dictation when translating", async () => {
    installRecognition();
    const { user } = setup();
    await user.type(textBox(), "Hello");
    await user.click(screen.getByRole("button", { name: "Start dictation" }));

    await user.keyboard("{Control>}{Enter}{/Control}");

    expect(lastRecognition().abort).toHaveBeenCalled();
  });
});

describe("dictation and listening", () => {
  async function translateAndListen() {
    installRecognition();
    installSpeechSynthesis(["fr-FR"]);
    const { user } = setup(() => json(200, translation({ translated_text: "Bonjour" })));
    await chooseTarget(user, "French");
    await user.type(textBox(), "Hello");
    await user.click(translateButton());
    await within(resultRegion()).findByText("Bonjour");
    return user;
  }

  it("keeps the mic closed while a translation is read aloud", async () => {
    const user = await translateAndListen();

    await user.click(screen.getByRole("button", { name: "Listen" }));

    expect(screen.getByRole("button", { name: "Start dictation" })).toBeDisabled();
  });

  it("pauses Listen while dictating", async () => {
    const user = await translateAndListen();

    await user.click(screen.getByRole("button", { name: "Start dictation" }));

    expect(screen.getByRole("button", { name: "Listen" })).toBeDisabled();
  });
});
