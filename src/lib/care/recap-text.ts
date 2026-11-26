import type { Locale } from "../data";
import type { RecapPart, RecapView } from "./types";

export function recapText(recap: RecapView, part: RecapPart) {
  const copy: Record<Locale, { date: string; contact: string; missing: string }> = {
    "en-IN": { date: "Follow-up date", contact: "Clinic contact", missing: "No follow-up date was recorded." },
    "te-IN": { date: "తదుపరి సందర్శన తేదీ", contact: "క్లినిక్ సంప్రదింపు", missing: "తదుపరి తేదీ నమోదు కాలేదు." },
    "ml-IN": { date: "തുടർ സന്ദർശന തീയതി", contact: "ക്ലിനിക് ബന്ധപ്പെടാൻ", missing: "തുടർ സന്ദർശന തീയതി രേഖപ്പെടുത്തിയിട്ടില്ല." },
  };
  const labels = copy[recap.locale];
  const date = recap.followUpDate ? `${labels.date}: ${new Intl.DateTimeFormat(recap.locale, {
    dateStyle: "long", timeZone: "Asia/Kolkata",
  }).format(new Date(`${recap.followUpDate}T12:00:00+05:30`))}` : labels.missing;
  const contact = `${labels.contact}: ${recap.contact}`;
  return part === "follow-up" ? date : part === "contact" ? contact : [recap.summary, date, contact].join("\n");
}
