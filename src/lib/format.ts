import type { Locale } from "./data";

export function formatDate(value: Date, locale: Locale = "en-IN") {
  return new Intl.DateTimeFormat(locale, {
    timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric",
  }).format(value);
}

export function formatDateTime(value: Date, locale: Locale = "en-IN") {
  return new Intl.DateTimeFormat(locale, {
    timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short",
  }).format(value);
}

export function formatTime(value: Date, locale: Locale = "en-IN") {
  return new Intl.DateTimeFormat(locale, { timeZone: "Asia/Kolkata", timeStyle: "short" }).format(value);
}
