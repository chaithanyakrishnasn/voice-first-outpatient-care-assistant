import { collection, type ClinicalDocument, type Conversation, type Encounter } from "../data";
import { staffEncounter } from "../intake/service";
import type { SourceReference } from "../voice/contracts";

type RecordScope = { actorId: string; role: "nurse" | "clinician"; patientId: string; encounterId: string };
export type { RecordScope };

export function recordScope(conversation: Conversation): RecordScope | undefined {
  const { actorId, role, patientId, encounterId } = conversation;
  if ((role === "nurse" || role === "clinician") && patientId && encounterId) {
    return { actorId, role, patientId, encounterId };
  }
}

export async function scopedRecords(scope: RecordScope) {
  const actor = { _id: scope.actorId, role: scope.role };
  const current = await staffEncounter(actor, scope.encounterId);
  if (current?.patientId !== scope.patientId) return null;
  const assignments = await collection("staffAssignments").find({ staffId: scope.actorId, active: true }).toArray();
  const encounters = await collection("encounters").find({
    patientId: scope.patientId, _id: { $in: assignments.map(({ encounterId }) => encounterId) },
  }).sort({ date: -1, _id: 1 }).toArray();
  const documents = await collection("documents").find({
    patientId: scope.patientId, encounterId: { $in: encounters.map(({ _id }) => _id) },
  }).sort({ date: -1, _id: 1 }).project<Pick<ClinicalDocument, "_id" | "title" | "date" | "type" | "encounterId" | "status">>({
    title: 1, date: 1, type: 1, encounterId: 1, status: 1,
  }).toArray();
  return { current, encounters, documents };
}

export type SearchRecords = NonNullable<Awaited<ReturnType<typeof scopedRecords>>>;
const istDay = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" });
const localMonth = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", month: "long" });
const recordTypes = {
  report: /\breports?\b|రిపోర్ట్|నివేదిక|റിപ്പോർട്ട്/iu,
  prescription: /\bprescriptions?\b|ప్రిస్క్రిప్షన్|മരുന്ന് കുറിപ്പ്|പ്രിസ്ക്രിപ്ഷൻ/iu,
  allergy: /\ballerg(?:y|ies)\b|అలెర్జీ|അലർജി/iu,
  "visit-note": /\b(?:visit|consultation) notes?\b|సందర్శన గమనిక|സന്ദർശന കുറിപ്പ്/iu,
};
const lastVisit = /\b(?:last|previous|prior) (?:visit|encounter|consultation)\b|గత సందర్శన|మునుపటి సందర్శన|കഴിഞ്ഞ സന്ദർശന/iu;
const currentVisit = /\b(?:this|current) (?:visit|encounter|consultation)\b|ఈ సందర్శన|ഈ സന്ദർശന/iu;
const lastResult = /\b(?:last one|last result|same (?:one|record|document)|show (?:it|that) again|open (?:it|that) again)\b|మళ్లీ చూపించు|വീണ്ടും കാണിക്കു/iu;

export function sourceReference(document: SearchRecords["documents"][number]): SourceReference {
  return { id: document._id, title: document.title, type: document.type, date: istDay.format(document.date), status: document.status };
}

function datesInQuery(input: string) {
  const iso = input.match(/\b\d{4}-\d{2}-\d{2}\b/u)?.[0];
  if (iso) return (date: Date) => istDay.format(date) === iso;
  const numeric = input.match(/\b(\d{1,2})[/-](\d{1,2})[/-](\d{4})\b/u);
  if (numeric) {
    const [, day, month, year] = numeric;
    return (date: Date) => istDay.format(date) === `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
  }
  const named = input.match(/\b(\d{1,2})\s+(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)(?:\s+(\d{4}))?\b/iu);
  if (named) {
    const [, day, month, year] = named;
    return (date: Date) => {
      const [actualYear, , actualDay] = istDay.format(date).split("-");
      return Number(actualDay) === Number(day) && localMonth.format(date).toLowerCase().startsWith(month.toLowerCase())
        && (!year || actualYear === year);
    };
  }
}

export function searchRecords<Document extends SearchRecords["documents"][number]>(query: string, records: Omit<SearchRecords, "documents"> & { documents: Document[] }, previousSourceId?: string) {
  const input = query.normalize("NFKC").toLowerCase();
  if (lastResult.test(input)) return records.documents.filter(({ _id }) => _id === previousSourceId);

  const types = (Object.keys(recordTypes) as ClinicalDocument["type"][]).filter((key) => recordTypes[key].test(input));
  const dateMatches = datesInQuery(input);
  let visit: Encounter | undefined;
  if (lastVisit.test(input)) visit = records.encounters.find(({ date }) => date < records.current.date);
  if (currentVisit.test(input)) visit = records.current;
  if (lastVisit.test(input) && !visit) return [];

  const byTitle = records.documents.filter(({ title }) => input.includes(title.toLowerCase()));
  if (!types.length && !visit && !dateMatches && !byTitle.length) return [];
  const matches = (byTitle.length ? byTitle : records.documents).filter((document) =>
    (!types.length || types.includes(document.type)) && (!visit || document.encounterId === visit._id)
      && (!dateMatches || dateMatches(document.date) || records.encounters.some(
        (encounter) => encounter._id === document.encounterId && dateMatches(encounter.date),
      )),
  );
  if (!/\b(?:latest|most recent|newest)\b|తాజా|ഏറ്റവും പുതിയ/iu.test(input) || !matches.length) return matches;
  return matches.filter(({ date }) => istDay.format(date) === istDay.format(matches[0].date));
}

export function spokenOption(text: string, candidates: { id: string }[]) {
  const value = text.normalize("NFKC").toLowerCase().trim().replace(/[.!?]+$/u, "");
  const ordinal = value.match(/^(?:(?:option|number|the) )?(\d{1,3}|first|second|third|one|two|three|ఒకటి|రెండు|మూడు|ഒന്ന്|രണ്ട്|മൂന്ന്)(?: one)?$/u);
  if (ordinal) {
    const ordinals: Record<string, number> = { first: 1, second: 2, third: 3, one: 1, two: 2, three: 3, ఒకటి: 1, రెండు: 2, మూడు: 3, ഒന്ന്: 1, രണ്ട്: 2, മൂന്ന്: 3 };
    return candidates[(ordinals[ordinal[1]] ?? Number(ordinal[1])) - 1]?.id;
  }
}

export function spokenRecordChoice(text: string, candidates: SourceReference[]) {
  const option = spokenOption(text, candidates);
  if (option) return option;
  const value = text.normalize("NFKC").toLowerCase().trim();
  const matches = candidates.filter(({ title, date }) =>
    value.includes(title.toLowerCase()) || datesInQuery(value)?.(new Date(`${date}T12:00:00Z`)),
  );
  return matches.length === 1 ? matches[0].id : undefined;
}
