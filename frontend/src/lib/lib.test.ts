import { describe, expect, it } from "vitest";

import { browserTargetLanguage } from "@/features/translate/hooks/useLanguagePreferences";
import { countCharacters, formatCount } from "@/lib/text";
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
