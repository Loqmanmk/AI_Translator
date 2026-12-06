/**
 * Safe access to localStorage: it can throw (private mode, storage full, disabled
 * cookies), and a preference that cannot be saved must never break the app.
 */
export function readStorage(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function writeStorage(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Preferences are a convenience; failing to save one is not an error for the user.
  }
}
