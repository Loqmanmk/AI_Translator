import { QueryClient, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { ApiError, apiRequest } from "@/api/client";
import {
  emptyResponseSchema,
  historySchema,
  languagesSchema,
  providersSchema,
  translationSchema,
  type HistoryItem,
  type Provider,
  type TranslateRequest,
} from "@/api/schemas";

const LANGUAGES_STALE_TIME_MS = 60 * 60 * 1000; // the catalogue rarely changes
// A long text on the local CPU model can take over a minute (nginx allows 120 s too).
const TRANSLATE_TIMEOUT_MS = 120_000;
// While a model is loading, check again every few seconds until it is ready.
const PROVIDERS_POLL_WHILE_LOADING_MS = 5000;
const MAX_QUERY_RETRIES = 2;
const HTTP_CLIENT_ERROR_MIN = 400;
const HTTP_SERVER_ERROR_MIN = 500;

export const queryKeys = {
  languages: ["languages"] as const,
  providers: ["providers"] as const,
  history: ["history"] as const,
};

/** Fetch the languages the user can choose from. */
export function fetchLanguages(signal?: AbortSignal) {
  return apiRequest("/languages", languagesSchema, { signal });
}

/** Fetch the translation engines and whether they are ready. */
export function fetchProviders(signal?: AbortSignal) {
  return apiRequest("/providers", providersSchema, { signal });
}

/** Translate a text. */
export function translateText(request: TranslateRequest) {
  return apiRequest("/translate", translationSchema, {
    method: "POST",
    body: request,
    timeoutMs: TRANSLATE_TIMEOUT_MS,
  });
}

export function useLanguages() {
  return useQuery({
    queryKey: queryKeys.languages,
    queryFn: ({ signal }) => fetchLanguages(signal),
    staleTime: LANGUAGES_STALE_TIME_MS,
  });
}

function isAnyLoading(providers: readonly Provider[] | undefined): boolean {
  return providers?.some((provider) => provider.status === "loading") ?? false;
}

export function useProviders() {
  return useQuery({
    queryKey: queryKeys.providers,
    queryFn: ({ signal }) => fetchProviders(signal),
    refetchInterval: (query) =>
      isAnyLoading(query.state.data) ? PROVIDERS_POLL_WHILE_LOADING_MS : false,
  });
}

export function useTranslateMutation() {
  const queryClient = useQueryClient();
  return useMutation<Awaited<ReturnType<typeof translateText>>, ApiError, TranslateRequest>({
    mutationFn: translateText,
    // The server added the translation to this browser's history: show it.
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.history }),
  });
}

/** Fetch this browser's recent translations, newest first. */
export function fetchHistory(signal?: AbortSignal) {
  return apiRequest("/history", historySchema, { signal });
}

/** Delete one translation from this browser's history. */
export function deleteHistoryItem(id: number) {
  return apiRequest(`/history/${String(id)}`, emptyResponseSchema, { method: "DELETE" });
}

export function useHistory() {
  return useQuery({
    queryKey: queryKeys.history,
    queryFn: ({ signal }) => fetchHistory(signal),
  });
}

export function useDeleteHistoryItem() {
  const queryClient = useQueryClient();
  return useMutation<undefined, ApiError, number>({
    mutationFn: deleteHistoryItem,
    onSuccess: (_, id) => {
      // Remove it at once (no flicker), then confirm with the server's list.
      queryClient.setQueryData<HistoryItem[]>(queryKeys.history, (items) =>
        items?.filter((item) => item.id !== id),
      );
      return queryClient.invalidateQueries({ queryKey: queryKeys.history });
    },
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
