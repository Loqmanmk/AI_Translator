import { vi } from "vitest";

import type { Language, Provider, Translation } from "@/api/schemas";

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

/** The JSON body of the most recent POST (request order varies with parallel queries). */
export function lastPostBody(fetchMock: ReturnType<typeof mockApi>): unknown {
  const post = fetchMock.mock.calls.findLast(([, init]) => init?.method === "POST");
  const body = post?.[1]?.body;
  return JSON.parse(typeof body === "string" ? body : "null");
}

export const PROVIDERS: Provider[] = [
  { name: "nllb", status: "loading", is_default: true },
  { name: "mymemory", status: "available", is_default: false },
];
