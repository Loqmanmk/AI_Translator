import { readStorage, writeStorage } from "@/lib/storage";

const STORAGE_KEY = "translator.clientId";
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const UUID_BYTES = 16;
const VERSION_BYTE = 6;
const VARIANT_BYTE = 8;

let sessionFallback: string | null = null;

/**
 * A random (version 4) UUID.
 *
 * `crypto.randomUUID()` only exists in secure contexts (HTTPS or localhost). On plain
 * HTTP, e.g. opening the app at a LAN address, the same UUID is built from
 * `crypto.getRandomValues()`, which is available everywhere and equally random.
 */
export function randomUuid(): string {
  if (typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  const bytes = crypto.getRandomValues(new Uint8Array(UUID_BYTES));
  bytes[VERSION_BYTE] = ((bytes[VERSION_BYTE] ?? 0) & 0x0f) | 0x40; // version 4
  bytes[VARIANT_BYTE] = ((bytes[VARIANT_BYTE] ?? 0) & 0x3f) | 0x80; // RFC 4122 variant
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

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
  sessionFallback ??= randomUuid();
  writeStorage(STORAGE_KEY, sessionFallback);
  return sessionFallback;
}
