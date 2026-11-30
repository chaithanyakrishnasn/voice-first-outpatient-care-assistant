import type { RecordedLocale } from "../locales";

export function translatedSentences(text: string, locale: RecordedLocale) {
  return Array.from(new Intl.Segmenter(locale, { granularity: "sentence" }).segment(text), ({ segment }) => segment.trim())
    .filter(Boolean);
}
