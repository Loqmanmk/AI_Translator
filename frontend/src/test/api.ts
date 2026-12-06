import { vi } from "vitest";

import type { Language, Translation } from "@/api/schemas";

type Handler = (init: RequestInit | undefined) => Response | Promise<Response>;

export const LANGUAGES: Language[] = [
  { code: "en", name: "English" },
  { code: "fr", name: "French" },
  { code: "de", name: "German" },
  { code: "es", name: "Spanish" },
];

export function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

export function translation(overrides: Partial<Translation> = {}): Translation {
  return {
    translated_text: "Bonjour le monde",
    detected_source_lang: null,
    provider: "mymemory",
    latency_ms: 120,
    ...overrides,
  };
}

/** Replace `fetch` with routes keyed by "METHOD /path"; unknown routes answer 404. */
export function mockApi(routes: Record<string, Handler>) {
  const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
    const url = input instanceof Request ? input.url : input.toString();
    const path = new URL(url, "http://localhost").pathname.replace("/api/v1", "");
    const handler = routes[`${init?.method ?? "GET"} ${path}`];
    return Promise.resolve(
      handler ? handler(init) : json(404, { error: { code: "not_found", message: "Not found" } }),
    );
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

/** The JSON body of the n-th call to `fetch`. */
export function requestBody(fetchMock: ReturnType<typeof mockApi>, call: number): unknown {
  const init = fetchMock.mock.calls[call]?.[1];
  return JSON.parse(typeof init?.body === "string" ? init.body : "null");
}
