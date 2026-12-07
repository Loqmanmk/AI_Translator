import { describe, expect, it, vi } from "vitest";
import { z } from "zod";

import { ApiError, apiRequest } from "@/api/client";
import { json } from "@/test/api";

const schema = z.object({ value: z.number() });

type FetchImplementation = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

function stubFetch(implementation: FetchImplementation) {
  const fetchMock = vi.fn(implementation);
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

async function caught(promise: Promise<unknown>): Promise<ApiError> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof ApiError) return error;
    throw error;
  }
  throw new Error("Expected the request to fail");
}

describe("apiRequest", () => {
  it("returns the validated response", async () => {
    const fetchMock = stubFetch(() => Promise.resolve(json(200, { value: 1 })));

    await expect(apiRequest("/thing", schema)).resolves.toEqual({ value: 1 });
    expect(fetchMock.mock.calls[0]?.[0]).toBe("/api/v1/thing");
  });

  it("sends JSON bodies", async () => {
    const fetchMock = stubFetch(() => Promise.resolve(json(200, { value: 1 })));

    await apiRequest("/thing", schema, { method: "POST", body: { a: 1 } });

    const init = fetchMock.mock.calls[0]?.[1];
    expect(init?.method).toBe("POST");
    expect(init?.body).toBe('{"a":1}');
    expect(init?.headers).toMatchObject({ "Content-Type": "application/json" });
  });

  it("uses the API's code and friendly message on errors", async () => {
    stubFetch(() =>
      Promise.resolve(json(422, { error: { code: "unsupported_language", message: "Nope." } })),
    );

    const error = await caught(apiRequest("/thing", schema));

    expect(error).toMatchObject({ code: "unsupported_language", message: "Nope.", status: 422 });
  });

  it("falls back to a generic message when the error body is not ours", async () => {
    stubFetch(() => Promise.resolve(new Response("<html>Bad gateway</html>", { status: 502 })));

    const error = await caught(apiRequest("/thing", schema));

    expect(error.code).toBe("http_error");
    expect(error.status).toBe(502);
    expect(error.message).toMatch(/Something went wrong/);
  });

  it("rejects a success response with an unexpected shape", async () => {
    stubFetch(() => Promise.resolve(json(200, { value: "not a number" })));

    expect((await caught(apiRequest("/thing", schema))).code).toBe("invalid_response");
  });

  it("reports network failures", async () => {
    stubFetch(() => Promise.reject(new TypeError("Failed to fetch")));

    const error = await caught(apiRequest("/thing", schema));

    expect(error.code).toBe("network");
    expect(error.message).toMatch(/couldn't reach/);
  });

  it("reports being offline when the browser is offline", async () => {
    stubFetch(() => Promise.reject(new TypeError("Failed to fetch")));
    Object.defineProperty(navigator, "onLine", { configurable: true, value: false });
    try {
      expect((await caught(apiRequest("/thing", schema))).code).toBe("offline");
    } finally {
      Object.defineProperty(navigator, "onLine", { configurable: true, value: true });
    }
  });

  it("lets caller cancellations through unchanged", async () => {
    const abort = new DOMException("Aborted", "AbortError");
    stubFetch(() => Promise.reject(abort));
    const controller = new AbortController();
    controller.abort();

    await expect(apiRequest("/thing", schema, { signal: controller.signal })).rejects.toBe(abort);
  });
});

describe("client id", () => {
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

  function sentClientId(fetchMock: ReturnType<typeof stubFetch>, call: number): string {
    const headers = fetchMock.mock.calls[call]?.[1]?.headers as Record<string, string>;
    return headers["X-Client-Id"] ?? "";
  }

  it("sends the same anonymous id with every request", async () => {
    const fetchMock = stubFetch(() => Promise.resolve(json(200, { value: 1 })));

    await apiRequest("/a", schema);
    await apiRequest("/b", schema, { method: "POST", body: {} });

    expect(sentClientId(fetchMock, 0)).toMatch(UUID);
    expect(sentClientId(fetchMock, 1)).toBe(sentClientId(fetchMock, 0));
    expect(window.localStorage.getItem("translator.clientId")).toBe(sentClientId(fetchMock, 0));
  });

  it("replaces a stored id that is not a UUID", async () => {
    window.localStorage.setItem("translator.clientId", "<script>");
    const fetchMock = stubFetch(() => Promise.resolve(json(200, { value: 1 })));

    await apiRequest("/a", schema);

    expect(sentClientId(fetchMock, 0)).toMatch(UUID);
  });

  it("accepts an empty 204 response", async () => {
    stubFetch(() => Promise.resolve(new Response(null, { status: 204 })));

    await expect(apiRequest("/a", z.undefined(), { method: "DELETE" })).resolves.toBeUndefined();
  });
});
