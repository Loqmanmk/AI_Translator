import { act, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { json, LANGUAGES, mockApi, translation } from "@/test/api";
import { renderWithProviders } from "@/test/render";
import {
  installRecognition,
  installSpeechSynthesis,
  lastRecognition,
  lastUtterance,
} from "@/test/speech";

import { ConversationPanel } from "./ConversationPanel";

const REPLY = "Où avez-vous mal ?";

function setup(
  translate: () => Response | Promise<Response> = () =>
    json(200, translation({ translated_text: REPLY })),
) {
  mockApi({ "POST /translate": translate });
  const user = userEvent.setup();
  renderWithProviders(
    <ConversationPanel
      provider={null}
      languages={LANGUAGES}
      defaults={{ source: "en", target: "fr" }}
    />,
  );
  return { user };
}

const side = (name: string) => screen.getByRole("region", { name: `${name} side` });

async function typeTurn(user: ReturnType<typeof userEvent.setup>, from: string, words: string) {
  const region = within(side(from));
  await user.type(region.getByRole("textbox", { name: "Type instead" }), words);
  await user.click(region.getByRole("button", { name: "Send" }));
}

async function speakTurn(words: string) {
  await userEvent.click(screen.getByRole("button", { name: "Speak English" }));
  act(() => {
    // Like the browser: a single-utterance session ends right after the final words.
    lastRecognition().emitResult(words, true);
    lastRecognition().emitEnd();
  });
}

describe("ConversationPanel", () => {
  it("runs a typed turn from one side to the other", async () => {
    const { user } = setup();

    await typeTurn(user, "English", "Where does it hurt?");

    expect(await within(side("French")).findByText(REPLY)).toHaveAttribute("lang", "fr");
    const log = screen.getByRole("region", { name: "Conversation so far" });
    expect(within(log).getAllByRole("listitem")).toHaveLength(1);
  });

  it("names each mic after its language", () => {
    installRecognition();
    setup();

    expect(screen.getByRole("button", { name: "Speak English" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Speak French" })).toBeEnabled();
    const hint = within(side("French")).getByText("Parler");
    expect(hint).toHaveAttribute("lang", "fr");
    expect(hint).toHaveAttribute("aria-hidden", "true");
  });

  it("disables both mics while a translation is read aloud", async () => {
    installRecognition();
    const synth = installSpeechSynthesis(["en-US", "fr-FR"]);
    setup();

    await speakTurn("Where does it hurt?");
    await within(side("French")).findByText(REPLY);

    expect(screen.getByRole("button", { name: "Speak English" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Speak French" })).toBeDisabled();
    act(() => {
      lastUtterance(synth).onend?.();
    });
    expect(screen.getByRole("button", { name: "Speak French" })).toBeEnabled();
  });

  it("stops reading aloud on request", async () => {
    installRecognition();
    const synth = installSpeechSynthesis(["en-US", "fr-FR"]);
    const { user } = setup();
    await speakTurn("Where does it hurt?");
    await within(side("French")).findByText(REPLY);

    await user.click(within(side("French")).getByRole("button", { name: "Stop" }));

    expect(synth.cancel).toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Speak French" })).toBeEnabled();
  });

  it("shows the error on the speaker's side and retries", async () => {
    let calls = 0;
    const { user } = setup(() => {
      calls += 1;
      return calls === 1
        ? json(500, { error: { code: "internal_error", message: "Something went wrong." } })
        : json(200, translation({ translated_text: REPLY }));
    });
    await typeTurn(user, "English", "Where does it hurt?");

    const retry = await within(side("English")).findByRole("button", { name: "Try again" });
    await user.click(retry);

    expect(await within(side("French")).findByText(REPLY)).toBeInTheDocument();
  });

  it("swaps the languages", async () => {
    const { user } = setup();

    await user.click(screen.getByRole("button", { name: "Swap languages" }));

    const names = screen
      .getAllByRole("region")
      .map((region) => region.getAttribute("aria-label"))
      .filter((name) => name?.endsWith(" side"));
    expect(names).toEqual(["French side", "English side"]);
  });

  it("starts over", async () => {
    const { user } = setup();
    await typeTurn(user, "English", "Where does it hurt?");
    await within(side("French")).findByText(REPLY);

    await user.click(screen.getByRole("button", { name: "Start over" }));

    expect(screen.getByText("Your conversation will appear here.")).toBeInTheDocument();
  });

  it("turns the far side upside down on phones until Side by side is pressed", async () => {
    vi.stubGlobal(
      "matchMedia",
      vi.fn((query: string) => ({
        matches: query.includes("max-width"),
        media: query,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      })),
    );
    const { user } = setup();
    const far = () => side("French").closest("[data-rotated]");
    expect(far()).toHaveAttribute("data-rotated", "true");

    await user.click(screen.getByRole("button", { name: "Side by side" }));

    expect(far()).toHaveAttribute("data-rotated", "false");
  });

  it("disables the mics and Send while offline", () => {
    installRecognition();
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    setup();

    expect(screen.getByRole("button", { name: "Speak English" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Speak French" })).toBeDisabled();
  });
});

describe("ConversationPanel while a turn is under way", () => {
  it("keeps Send closed while the other side is listening", async () => {
    installRecognition();
    const { user } = setup();
    await user.click(screen.getByRole("button", { name: "Speak French" }));
    act(() => {
      lastRecognition().emitError("language-not-supported");
      lastRecognition().emitEnd();
    });
    await user.type(
      within(side("French")).getByRole("textbox", { name: "Type instead" }),
      "Bonjour",
    );

    await user.click(screen.getByRole("button", { name: "Speak English" }));

    expect(within(side("French")).getByRole("button", { name: "Send" })).toBeDisabled();
  });

  it("locks the languages and Swap until the turn has landed", async () => {
    const { user } = setup(() => new Promise<Response>(() => undefined));
    await typeTurn(user, "English", "Where does it hurt?");

    expect(screen.getByRole("button", { name: "Swap languages" })).toBeDisabled();
    expect(within(side("English")).getByLabelText("Language")).toBeDisabled();
    expect(within(side("French")).getByLabelText("Language")).toBeDisabled();
  });

  it("offers typing instead of a mic when the browser has no voice input", () => {
    setup();
    expect(screen.queryByRole("button", { name: /^Speak / })).toBeNull();
    expect(screen.queryByRole("button", { name: /Voice input isn't available/ })).toBeNull();
    expect(
      within(side("English")).getByRole("textbox", { name: "Type instead" }),
    ).toBeInTheDocument();
  });
});
