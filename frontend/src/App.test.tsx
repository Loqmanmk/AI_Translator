import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { App } from "@/App";
import { json, LANGUAGES, mockApi } from "@/test/api";
import { renderWithProviders } from "@/test/render";

describe("App", () => {
  it("has banner and main landmarks with a page heading", () => {
    mockApi({ "GET /languages": () => json(200, LANGUAGES) });
    renderWithProviders(<App />);

    expect(screen.getByRole("banner")).toBeInTheDocument();
    expect(screen.getByRole("main")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "Translate" })).toBeInTheDocument();
  });

  it("cycles the theme and applies dark mode", async () => {
    mockApi({ "GET /languages": () => json(200, LANGUAGES) });
    const user = userEvent.setup();
    renderWithProviders(<App />);

    await user.click(screen.getByRole("button", { name: "Theme: System. Switch to Light" }));
    expect(document.documentElement).not.toHaveClass("dark");

    await user.click(screen.getByRole("button", { name: "Theme: Light. Switch to Dark" }));
    expect(document.documentElement).toHaveClass("dark");
    expect(window.localStorage.getItem("translator.theme")).toBe("dark");
  });
});
