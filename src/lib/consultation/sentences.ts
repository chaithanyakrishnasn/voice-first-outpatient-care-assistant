import type { Locale } from "../data";

export function translatedSentences(text: string, locale: Locale) {
  return Array.from(new Intl.Segmenter(locale, { granularity: "sentence" }).segment(text), ({ segment }) => segment.trim())
    .filter(Boolean);
}
