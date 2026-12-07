import type { z } from "zod";

import { errorResponseSchema } from "@/api/schemas";
import { getClientId } from "@/lib/clientId";

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? "/api/v1";
const REQUEST_TIMEOUT_MS = 20_000;
/** Scopes history to this browser (see lib/clientId). */
const CLIENT_ID_HEADER = "X-Client-Id";

/** Error codes produced in the browser (the API has its own, e.g. `unsupported_language`). */
export const ClientErrorCode = {
  Offline: "offline",
  Timeout: "timeout",
  Network: "network",
  InvalidResponse: "invalid_response",
  Http: "http_error",
} as const;

const CLIENT_MESSAGES: Record<string, string> = {
  [ClientErrorCode.Offline]: "You're offline. Check your connection and try again.",
  [ClientErrorCode.Timeout]: "This is taking too long. Please try again.",
  [ClientErrorCode.Network]: "We couldn't reach the translation service. Please try again.",
  [ClientErrorCode.InvalidResponse]:
    "Something went wrong on our side. Please try again in a moment.",
  [ClientErrorCode.Http]: "Something went wrong. Please try again.",
};

/** A failed API call, with a message that is safe and friendly to show to users. */
export class ApiError extends Error {
  readonly code: string;
  readonly status: number | null;

  constructor(code: string, message: string, status: number | null = null) {
    super(message);
    this.name = "ApiError";
    this.code = code;
    this.status = status;
  }

  static fromCode(code: string, status: number | null = null): ApiError {
    return new ApiError(
      code,
      CLIENT_MESSAGES[code] ?? CLIENT_MESSAGES[ClientErrorCode.Http] ?? "",
      status,
    );
  }
}

interface RequestOptions {
  method?: "GET" | "POST" | "DELETE";
  body?: unknown;
  signal?: AbortSignal;
  /** Overrides the default timeout (a long text on the local model takes a while). */
  timeoutMs?: number;
}

/**
 * Call the API and validate the response with `schema`.
 * Every failure becomes an `ApiError`, so the UI handles errors in one way.
 */
export async function apiRequest<T>(
  path: string,
  schema: z.ZodType<T>,
  { method = "GET", body, signal, timeoutMs = REQUEST_TIMEOUT_MS }: RequestOptions = {},
): Promise<T> {
  const response = await send(path, method, body, signal, timeoutMs);
  const payload: unknown = await response.json().catch(() => undefined);
  if (!response.ok) {
    throw toApiError(payload, response.status);
  }
  const parsed = schema.safeParse(payload);
  if (!parsed.success) {
    throw ApiError.fromCode(ClientErrorCode.InvalidResponse, response.status);
  }
  return parsed.data;
}

async function send(
  path: string,
  method: string,
  body: unknown,
  signal: AbortSignal | undefined,
  timeoutMs: number,
): Promise<Response> {
  const timeout = AbortSignal.timeout(timeoutMs);
  try {
    return await fetch(`${API_BASE_URL}${path}`, {
      method,
      headers: {
        [CLIENT_ID_HEADER]: getClientId(),
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    });
  } catch (error) {
    if (signal?.aborted) throw error; // cancelled by the caller (e.g. React Query): not a failure
    if (timeout.aborted) throw ApiError.fromCode(ClientErrorCode.Timeout);
    const offline = typeof navigator !== "undefined" && !navigator.onLine;
    throw ApiError.fromCode(offline ? ClientErrorCode.Offline : ClientErrorCode.Network);
  }
}

function toApiError(payload: unknown, status: number): ApiError {
  const parsed = errorResponseSchema.safeParse(payload);
  if (parsed.success) {
    return new ApiError(parsed.data.error.code, parsed.data.error.message, status);
  }
  return ApiError.fromCode(ClientErrorCode.Http, status);
}
