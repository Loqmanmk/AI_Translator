/** "Speak" in a few common languages, shown under each mic as a friendly hint. */
export const SPEAK_WORD: Readonly<Record<string, string>> = {
  en: "Speak",
  fr: "Parler",
  es: "Hablar",
  de: "Sprechen",
  it: "Parla",
  pt: "Falar",
  nl: "Spreek",
  ar: "تحدّث",
  ru: "Говорить",
  tr: "Konuş",
  hi: "बोलिए",
  ja: "話す",
  ko: "말하기",
  "zh-CN": "说话",
  "zh-TW": "說話",
};

export function speakWordFor(code: string): string | undefined {
  return SPEAK_WORD[code];
}
