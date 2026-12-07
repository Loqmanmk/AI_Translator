import { describe, expect, it, vi } from "vitest";

import { browserTargetLanguage } from "@/features/translate/hooks/useLanguagePreferences";
import { countCharacters, formatCount } from "@/lib/text";
import { randomUuid } from "@/lib/clientId";
import { formatRelativeTime } from "@/lib/time";
import { nextTheme } from "@/lib/useTheme";

describe("countCharacters", () => {
  it.each([
    ["", 0],
    ["héllo", 5],
    ["😀", 1],
    ["日本語", 3],
  ])("counts %j as %i", (text, expected) => {
    expect(countCharacters(text)).toBe(expected);
  });
});

describe("formatCount", () => {
  it("adds thousands separators", () => {
    expect(formatCount(5000)).toBe("5,000");
  });
});

describe("browserTargetLanguage", () => {
  it.each([
    ["fr-FR", "fr"],
    ["de", "de"],
    ["en-US", "es"],
    ["zh-TW", "zh-TW"],
    ["zh-HK", "zh-TW"],
    ["zh-CN", "zh-CN"],
  ])("maps %s to %s", (locale, expected) => {
    expect(browserTargetLanguage(locale)).toBe(expected);
  });
});

describe("nextTheme", () => {
  it("cycles light → dark → system → light", () => {
    expect(nextTheme("light")).toBe("dark");
    expect(nextTheme("dark")).toBe("system");
    expect(nextTheme("system")).toBe("light");
  });
});

describe("formatRelativeTime", () => {
  const now = new Date("2026-12-07T12:00:00Z");

  it.each([
    ["2026-12-07T11:59:30Z", "just now"],
    ["2026-12-07T11:55:00Z", "5 minutes ago"],
    ["2026-12-07T09:00:00Z", "3 hours ago"],
    ["2026-12-06T10:00:00Z", "yesterday"],
    ["2026-11-01T10:00:00Z", "Nov 1, 2026"],
  ])("formats %s as %s", (date, expected) => {
    expect(formatRelativeTime(new Date(date), now)).toBe(expected);
  });
});

describe("randomUuid", () => {
  const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

  it("uses crypto.randomUUID when the page is a secure context", () => {
    expect(randomUuid()).toMatch(UUID_V4);
  });

  it("still works on plain HTTP, where randomUUID does not exist", () => {
    vi.stubGlobal("crypto", { getRandomValues: crypto.getRandomValues.bind(crypto) });

    const ids = new Set(Array.from({ length: 50 }, () => randomUuid()));

    expect(ids.size).toBe(50);
    for (const id of ids) expect(id).toMatch(UUID_V4);
  });
});
