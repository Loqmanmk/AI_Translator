/**
 * Count characters the way the server does (Unicode code points), so an emoji counts
 * as one character and the client-side limit always agrees with the API.
 */
export function countCharacters(text: string): number {
  return Array.from(text).length;
}

const numberFormatter = new Intl.NumberFormat("en");

/** Format a count with thousands separators (e.g. 5,000). */
export function formatCount(value: number): string {
  return numberFormatter.format(value);
}
