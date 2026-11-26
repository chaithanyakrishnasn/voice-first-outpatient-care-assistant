import type { AppointmentIntent, SlotPreview } from "./types";
import type { Locale } from "../data";

const timeZone = "Asia/Kolkata";
const isoDay = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" });
const dayNames = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const months = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const localDayNames = ["ఆదివారం|ഞായർ", "సోమవారం|തിങ്കൾ", "మంగళవారం|ചൊവ്വ", "బుధవారం|ബുധൻ", "గురువారం|വ്യാഴം",
  "శుక్రవారం|വെള്ളി", "శనివారం|ശനി"];

export function validIsoDate(value: string) {
  const parsed = new Date(`${value}T00:00:00Z`);
  return /^\d{4}-\d{2}-\d{2}$/u.test(value) && Number.isFinite(+parsed) && parsed.toISOString().slice(0, 10) === value;
}

function explicitDate(text: string, year: number) {
  const iso = text.match(/\b\d{4}-\d{2}-\d{2}\b/u)?.[0];
  if (iso) return iso;
  const numeric = text.match(/\b(\d{1,2})[/-](\d{1,2})[/-](\d{4})\b/u);
  if (numeric) return `${numeric[3]}-${numeric[2].padStart(2, "0")}-${numeric[1].padStart(2, "0")}`;
  const named = text.match(/\b(\d{1,2})(?:st|nd|rd|th)?\s+([a-z]{3,9})(?:\s+(\d{4}))?\b/iu);
  const monthFirst = text.match(/\b([a-z]{3,9})\s+(\d{1,2})(?:st|nd|rd|th)?(?:[,]?\s+(\d{4}))?\b/iu);
  const candidates = [named && [named[1], named[2], named[3]], monthFirst && [monthFirst[2], monthFirst[1], monthFirst[3]]];
  for (const match of candidates) {
    if (!match) continue;
    const month = months.indexOf(match[1].toLowerCase().slice(0, 3));
    if (month >= 0) return `${match[2] ?? year}-${String(month + 1).padStart(2, "0")}-${match[0].padStart(2, "0")}`;
  }
}

export function appointmentIntent(text: string, now = new Date()): AppointmentIntent | undefined {
  const kind = /\bcancel|రద్దు|റദ്ദാ/iu.test(text) ? "cancel"
    : /\b(?:reschedul|move|chang)|మార్చు|മാറ്റ/u.test(text.toLowerCase()) ? "reschedule"
      : /\b(?:book|schedule|reserv)|బుక్|ബുക്ക്/iu.test(text) ? "book" : undefined;
  if (!kind) return;
  const today = new Date(`${isoDay.format(now)}T00:00:00Z`);
  const date = explicitDate(text, today.getUTCFullYear());
  const weekday = dayNames.findIndex((name, index) => new RegExp(`\\b${name}\\b|${localDayNames[index]}`, "iu").test(text));
  let day = date;
  if (!date && /\btomorrow\b|రేపు|നാളെ/iu.test(text)) day = addDays(today, 1);
  else if (!date && weekday >= 0) day = addDays(today, (weekday - today.getUTCDay() + 7) % 7 || 7);
  else if (!date && /\btoday\b|ఈరోజు|ഇന്ന്/iu.test(text)) day = addDays(today, 0);
  const period = /\bmorning\b|ఉదయం|രാവിലെ/iu.test(text) ? "morning"
    : /\bafternoon\b|మధ్యాహ్నం|ഉച്ച/iu.test(text) ? "afternoon"
      : /\bevening\b|సాయంత్రం|വൈകുന്നേരം/iu.test(text) ? "evening" : undefined;
  return { kind, date: day, period };
}

function addDays(date: Date, amount: number) {
  const next = new Date(date);
  next.setUTCDate(next.getUTCDate() + amount);
  return next.toISOString().slice(0, 10);
}

export function slotWindow(intent: AppointmentIntent, now = new Date()) {
  if (intent.date && !validIsoDate(intent.date)) return null;
  if (!intent.date && !intent.period) return { start: now };
  const day = intent.date ?? isoDay.format(now);
  const [startHour, endHour] = intent.period === "morning" ? [0, 12]
    : intent.period === "afternoon" ? [12, 17] : intent.period === "evening" ? [17, 24] : [0, 24];
  const midnight = +new Date(`${day}T00:00:00+05:30`);
  return {
    start: new Date(Math.max(+now, midnight + startHour * 3_600_000)),
    end: new Date(midnight + endHour * 3_600_000),
  };
}

export function slotLabel(slot: SlotPreview, locale: Locale) {
  const formatter = new Intl.DateTimeFormat(locale, { timeZone, dateStyle: "full", timeStyle: "short" });
  return `${formatter.format(new Date(slot.startsAt))} IST · ${slot.clinician} · ${slot.location}`;
}
