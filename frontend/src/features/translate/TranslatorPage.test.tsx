import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { TranslatorPage } from "@/features/translate/TranslatorPage";
import { json, LANGUAGES, lastPostBody, mockApi, PROVIDERS, translation } from "@/test/api";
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
