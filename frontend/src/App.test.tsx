import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { App } from "@/App";

describe("App", () => {
  it("renders the product name as the main heading", () => {
    render(<App />);

    expect(screen.getByRole("heading", { level: 1, name: "AI Translator" })).toBeInTheDocument();
  });

  it("wraps content in a main landmark", () => {
    render(<App />);

    expect(screen.getByRole("main")).toBeInTheDocument();
  });
});
