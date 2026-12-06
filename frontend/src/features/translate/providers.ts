import type { Provider } from "@/api/schemas";

/** Select value meaning "let the server choose" (best available, with fallback). */
export const AUTOMATIC_PROVIDER = "";

/** Long names for the engine picker. */
const PROVIDER_LABELS: Record<string, string> = {
  nllb: "NLLB · runs locally",
  google: "Google Translate",
  mymemory: "MyMemory",
};

/** Short names for the result footer. */
const PROVIDER_SHORT_NAMES: Record<string, string> = {
  nllb: "NLLB",
  google: "Google",
  mymemory: "MyMemory",
  none: "Same language",
};

const STATUS_SUFFIX: Record<Provider["status"], string> = {
  available: "",
  loading: " (loading…)",
  unavailable: " (unavailable)",
};

export function providerLabel(provider: Provider): string {
  return `${PROVIDER_LABELS[provider.name] ?? provider.name}${STATUS_SUFFIX[provider.status]}`;
}

export function providerShortName(name: string): string {
  return PROVIDER_SHORT_NAMES[name] ?? name;
}
