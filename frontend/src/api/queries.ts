import { QueryClient, useMutation, useQuery } from "@tanstack/react-query";

import { ApiError, apiRequest } from "@/api/client";
import { languagesSchema, translationSchema, type TranslateRequest } from "@/api/schemas";

const LANGUAGES_STALE_TIME_MS = 60 * 60 * 1000; // the catalogue rarely changes
const MAX_QUERY_RETRIES = 2;
const HTTP_CLIENT_ERROR_MIN = 400;
const HTTP_SERVER_ERROR_MIN = 500;

export const queryKeys = {
  languages: ["languages"] as const,
};

/** Fetch the languages the user can choose from. */
export function fetchLanguages(signal?: AbortSignal) {
  return apiRequest("/languages", languagesSchema, { signal });
}

/** Translate a text. */
export function translateText(request: TranslateRequest) {
  return apiRequest("/translate", translationSchema, { method: "POST", body: request });
}

export function useLanguages() {
  return useQuery({
    queryKey: queryKeys.languages,
    queryFn: ({ signal }) => fetchLanguages(signal),
    staleTime: LANGUAGES_STALE_TIME_MS,
  });
}

export function useTranslateMutation() {
  return useMutation<Awaited<ReturnType<typeof translateText>>, ApiError, TranslateRequest>({
    mutationFn: translateText,
  });
}

/** Retrying cannot fix a request the server rejected (4xx); network and 5xx errors may pass. */
function shouldRetry(failureCount: number, error: Error): boolean {
  const status = error instanceof ApiError ? error.status : null;
  const isClientError =
    status !== null && status >= HTTP_CLIENT_ERROR_MIN && status < HTTP_SERVER_ERROR_MIN;
  return !isClientError && failureCount < MAX_QUERY_RETRIES;
}

export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: shouldRetry, refetchOnWindowFocus: false },
      // Translations are never retried automatically: the user decides (Try again).
      mutations: { retry: false },
    },
  });
}
