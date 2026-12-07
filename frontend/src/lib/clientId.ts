import { readStorage, writeStorage } from "@/lib/storage";

const STORAGE_KEY = "translator.clientId";
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

let sessionFallback: string | null = null;

/**
 * Anonymous, random id for this browser. It scopes translation history so each browser
 * sees only its own (see docs/adr/0007). It identifies nobody: it is never derived from
 * user data and is only sent to our own API. If storage is unavailable, the id lasts
 * for this page session only.
 */
export function getClientId(): string {
  const stored = readStorage(STORAGE_KEY);
  if (stored && UUID_PATTERN.test(stored)) {
    return stored;
  }
  sessionFallback ??= crypto.randomUUID();
  writeStorage(STORAGE_KEY, sessionFallback);
  return sessionFallback;
}
