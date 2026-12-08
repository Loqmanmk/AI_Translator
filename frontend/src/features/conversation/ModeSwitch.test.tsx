import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { TranslatorPage } from "@/features/translate/TranslatorPage";
import { json, LANGUAGES, mockApi, PROVIDERS } from "@/test/api";
import { renderWithProviders } from "@/test/render";
import { installRecognition, installSpeechSynthesis, lastRecognition } from "@/test/speech";

function setup() {
  mockApi({
    "GET /languages": () => json(200, LANGUAGES),
    "GET /providers": () => json(200, PROVIDERS),
    "GET /history": () => json(200, []),
  });
  const user = userEvent.setup();
  const view = renderWithProviders(<TranslatorPage />);
  return { user, view };
}

const radio = (name: string) => screen.getByRole("radio", { name });

describe("mode switch", () => {
  it("switches to Conversation and hides the translate form and history", async () => {
    const { user } = setup();

    await user.click(radio("Conversation"));

    expect(radio("Conversation")).toHaveAttribute("aria-checked", "true");
    expect(screen.queryByRole("textbox", { name: "Text to translate" })).toBeNull();
    expect(screen.queryByRole("region", { name: "Recent translations" })).toBeNull();
    expect(screen.getByRole("region", { name: "Conversation" })).toBeInTheDocument();
  });

  it("remembers the mode", async () => {
    const { user, view } = setup();
    await user.click(radio("Conversation"));
    view.unmount();

    setup();

    expect(radio("Conversation")).toHaveAttribute("aria-checked", "true");
  });

  it("moves between modes with the arrow keys", async () => {
    const { user } = setup();
    radio("Translate").focus();

    await user.keyboard("{ArrowRight}");

    expect(radio("Conversation")).toHaveAttribute("aria-checked", "true");
    expect(radio("Conversation")).toHaveFocus();
  });

  it("switching mode stops listening and speaking", async () => {
    installRecognition();
    const synth = installSpeechSynthesis(["en-US"]);
    const { user } = setup();
    await user.click(screen.getByRole("button", { name: "Start dictation" }));
    const recognition = lastRecognition();

    await user.click(radio("Conversation"));

    expect(recognition.abort).toHaveBeenCalled();
    expect(synth.cancel).toHaveBeenCalled();
  });
});
