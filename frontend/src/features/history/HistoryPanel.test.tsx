import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import type { HistoryItem } from "@/api/schemas";
import { TranslatorPage } from "@/features/translate/TranslatorPage";
import { json, LANGUAGES, mockApi, PROVIDERS, translation } from "@/test/api";
import { renderWithProviders } from "@/test/render";

const MINUTE = 60_000;

function historyItem(overrides: Partial<HistoryItem> = {}): HistoryItem {
  return {
    id: 1,
    created_at: new Date(Date.now() - 5 * MINUTE).toISOString(),
    text: "Where is the station?",
    translated_text: "¿Dónde está la estación?",
    source_lang: "en",
    detected_source_lang: null,
    target_lang: "es",
    provider: "nllb",
    ...overrides,
  };
}

function setup(history: () => Response) {
  const fetchMock = mockApi({
    "GET /languages": () => json(200, LANGUAGES),
    "GET /providers": () => json(200, PROVIDERS),
    "GET /history": history,
    "DELETE /history/1": () => new Response(null, { status: 204 }),
    "POST /translate": () => json(200, translation({ translated_text: "Bonjour" })),
  });
  const user = userEvent.setup();
  renderWithProviders(<TranslatorPage />);
  return { fetchMock, user };
}

const panel = () => screen.getByRole("region", { name: "Recent translations" });

function urlOf(input: RequestInfo | URL): string {
  return input instanceof Request ? input.url : input.toString();
}

const historyCalls = (fetchMock: ReturnType<typeof mockApi>) =>
  fetchMock.mock.calls.filter(
    ([input, init]) => urlOf(input).endsWith("/history") && init?.method === "GET",
  ).length;

function nth(elements: HTMLElement[], index: number): HTMLElement {
  const element = elements[index];
  if (!element) throw new Error(`Expected at least ${String(index + 1)} elements`);
  return element;
}

describe("HistoryPanel", () => {
  it("shows a friendly empty state", async () => {
    setup(() => json(200, []));

    expect(
      await within(panel()).findByText("Your translations will show up here."),
    ).toBeInTheDocument();
  });

  it("lists entries with language pair, time and both texts", async () => {
    setup(() =>
      json(200, [
        historyItem(),
        historyItem({ id: 2, source_lang: null, detected_source_lang: "fr", text: "Bonjour" }),
      ]),
    );

    const items = await within(panel()).findAllByRole("listitem");
    expect(items).toHaveLength(2);
    const first = within(nth(items, 0));
    expect(first.getByText("EN › ES")).toBeInTheDocument();
    expect(first.getByText("5 minutes ago")).toBeInTheDocument();
    expect(first.getByText("¿Dónde está la estación?")).toHaveAttribute("lang", "es");
    expect(first.getByText("¿Dónde está la estación?")).toHaveAttribute("dir", "auto");
    expect(first.getByText("Where is the station?")).toHaveAttribute("dir", "auto");
    expect(within(nth(items, 1)).getByText("FR › ES")).toBeInTheDocument(); // detected source
  });

  it("restores an entry without a new request", async () => {
    const scrollTo = vi.fn();
    vi.stubGlobal("scrollTo", scrollTo);
    const { user, fetchMock } = setup(() => json(200, [historyItem()]));
    await within(panel()).findAllByRole("listitem");

    await user.click(screen.getByRole("button", { name: "Restore: Where is the station?" }));

    expect(screen.getByRole("textbox", { name: "Text to translate" })).toHaveValue(
      "Where is the station?",
    );
    expect(screen.getByLabelText("From")).toHaveValue("en");
    expect(screen.getByLabelText("To")).toHaveValue("es");
    const result = screen.getByRole("region", { name: "Translation" });
    expect(within(result).getByText("¿Dónde está la estación?")).toBeInTheDocument();
    expect(result).toHaveTextContent("NLLB · from history");
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === "POST")).toBe(false);
    expect(scrollTo).toHaveBeenCalled();
  });

  it("restores an auto-detected entry with auto-detect selected", async () => {
    const { user } = setup(() =>
      json(200, [historyItem({ source_lang: null, detected_source_lang: "en" })]),
    );
    await within(panel()).findAllByRole("listitem");

    await user.click(screen.getByRole("button", { name: /Restore/ }));

    expect(screen.getByLabelText("From")).toHaveValue("auto");
    expect(screen.getByText("Detected: English")).toBeInTheDocument();
  });

  it("deletes an entry and confirms with a toast", async () => {
    let deleted = false;
    const { user, fetchMock } = setup(() => json(200, deleted ? [] : [historyItem()]));
    await within(panel()).findAllByRole("listitem");

    deleted = true;
    await user.click(screen.getByRole("button", { name: "Delete: Where is the station?" }));

    expect(await screen.findByText("Removed from history")).toBeInTheDocument();
    await waitFor(() => {
      expect(within(panel()).queryAllByRole("listitem")).toHaveLength(0);
    });
    const deleteCall = fetchMock.mock.calls.find(([, init]) => init?.method === "DELETE");
    expect(deleteCall && urlOf(deleteCall[0])).toMatch(/\/history\/1$/);
  });

  it("refreshes the list after a translation", async () => {
    const { user, fetchMock } = setup(() => json(200, []));
    await within(panel()).findByText("Your translations will show up here.");
    const before = historyCalls(fetchMock);

    await user.type(screen.getByRole("textbox", { name: "Text to translate" }), "Hello");
    await user.click(screen.getByRole("button", { name: /translate/i }));
    await screen.findByText("Bonjour");

    await waitFor(() => {
      expect(historyCalls(fetchMock)).toBeGreaterThan(before);
    });
  });

  it("offers a retry when history cannot be loaded", async () => {
    let calls = 0;
    const { user } = setup(() => {
      calls += 1;
      return calls === 1 ? json(500, {}) : json(200, [historyItem()]);
    });

    const alert = await within(panel()).findByRole("alert");
    expect(alert).toHaveTextContent("We couldn't load your recent translations.");
    await user.click(
      within(alert).getByRole("button", { name: "Try again to load your recent translations" }),
    );

    expect(await within(panel()).findAllByRole("listitem")).toHaveLength(1);
  });
});
