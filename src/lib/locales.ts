export const supportedLocales = ["en-IN", "hi-IN", "kn-IN"] as const;
export type Locale = typeof supportedLocales[number];

export const legacyLocaleReplacements = { "te-IN": "hi-IN", "ml-IN": "kn-IN" } as const;
export type RecordedLocale = Locale | keyof typeof legacyLocaleReplacements;

export const languageNames = {
  "en-IN": "Indian English", "hi-IN": "Hindi", "kn-IN": "Kannada",
} satisfies Record<Locale, string>;

export function isSupportedLocale(value: unknown): value is Locale {
  return supportedLocales.some((locale) => locale === value);
}

export function preferredLocale(value: unknown): Locale | undefined {
  if (isSupportedLocale(value)) return value;
  if (value === "te-IN" || value === "ml-IN") return legacyLocaleReplacements[value];
}

export function normalizeDigits(value: string) {
  return value.replace(/[०-९೦-೯]/gu, (digit) => String(digit.charCodeAt(0) - (digit >= "೦" ? 0x0ce6 : 0x0966)));
}
