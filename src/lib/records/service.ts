import { createHash } from "node:crypto";
import { patientVisit, type PatientVisitScope } from "../care/access";
import { collection, type Actor, type ClinicalDocument } from "../data";
import { staffEncounter } from "../intake/service";
import { readDocument } from "../workspace";
import type { CareTeamQuestion, MedicationReminder, RecordGuard } from "./types";

export async function personalRecords(scope: PatientVisitScope) {
  const context = await patientVisit(scope, "records");
  if (!context) return null;
  const encounters = await collection("encounters").find({ patientId: scope.patientId }).sort({ date: -1, _id: 1 }).toArray();
  const documents = await collection("documents").find({
    patientId: scope.patientId, patientVisible: true, encounterId: { $in: encounters.map(({ _id }) => _id) },
  }).sort({ date: -1, _id: 1 }).toArray();
  return { current: context.encounter, encounters, documents };
}

export function recordGuard(document: ClinicalDocument): RecordGuard {
  const { _id, date, title, status, sections, medications, superseded, locale } = document;
  return {
    id: _id,
    fingerprint: createHash("sha256").update(JSON.stringify([date, title, status, sections, medications, superseded, locale])).digest("hex"),
  };
}

export function activePrescriptions(documents: ClinicalDocument[]) {
  return documents.filter(({ type, status, superseded }) => type === "prescription" && status === "available" && !superseded);
}

const normalize = (value: string) => value.trim().toLowerCase();
export const sameMedicine = (left: string, right: string) => normalize(left) === normalize(right);
const clock = /^([01]\d|2[0-3]):[0-5]\d$/u;

export function medicationInstruction(documents: ClinicalDocument[], name: string) {
  const matches = activePrescriptions(documents).flatMap((document) =>
    (document.medications ?? []).filter(({ name: value }) => sameMedicine(value, name))
      .map((medication) => ({ document, medication })),
  );
  const latest = matches[0];
  if (!latest) return null;
  const { instructions, dailyTime } = latest.medication;
  const differs = matches.some(({ medication }) =>
    normalize(medication.instructions) !== normalize(instructions) || medication.dailyTime !== dailyTime,
  );
  const times = instructions.match(/\b(?:[01]\d|2[0-3]):[0-5]\d\b/gu);
  const hasExactSchedule = dailyTime && clock.test(dailyTime) && /\bdaily\b/iu.test(instructions)
    && times?.length === 1 && times[0] === dailyTime && !/\b(?:if|unless|except|as needed)\b/iu.test(instructions);
  return { latest, matches, differs, dailyTime: !differs && hasExactSchedule ? dailyTime : undefined };
}

const clinicDay = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" });
const appointmentTime = (day: string, time: string) => new Date(`${day}T${time}:00+05:30`);

export function firstReminderDay(time: string, now = new Date()) {
  const today = clinicDay.format(now);
  return appointmentTime(today, time) >= now ? today : clinicDay.format(new Date(+now + 86_400_000));
}

export function reminderDue(reminder: Pick<MedicationReminder, "startsOn" | "dailyTime">, now = new Date()) {
  const today = clinicDay.format(now);
  const date = today < reminder.startsOn ? reminder.startsOn : today;
  const scheduledAt = appointmentTime(date, reminder.dailyTime);
  return { scheduledAt, due: scheduledAt <= now };
}

export async function saveReminder(scope: PatientVisitScope, plan: {
  medication: string; sourceId: string; startsOn: string; dailyTime: string;
}) {
  if (scope.actorRole !== "patient") return null;
  const records = await personalRecords(scope);
  const recorded = records && medicationInstruction(records.documents, plan.medication);
  if (!recorded || recorded.latest.document._id !== plan.sourceId || recorded.dailyTime !== plan.dailyTime) return null;
  const reminder: MedicationReminder = {
    _id: createHash("sha256").update(JSON.stringify([scope.patientId, normalize(plan.medication), plan.sourceId, plan.dailyTime])).digest("hex"),
    encounterId: scope.encounterId, patientId: scope.patientId, medication: plan.medication,
    sourceId: plan.sourceId, startsOn: plan.startsOn, dailyTime: plan.dailyTime, createdAt: new Date(),
  };
  // One confirmed schedule per medicine and source.
  const saved = await collection("medicationReminders").findOneAndUpdate({
    _id: reminder._id, patientId: scope.patientId,
  }, { $setOnInsert: reminder }, { upsert: true, returnDocument: "after" });
  return saved;
}

export async function patientReminders(actor: Actor, patientId: string) {
  if (actor.role !== "patient" || !await collection("patients").findOne({ _id: patientId, accountId: actor._id })) return [];
  const [reminders, records] = await Promise.all([
    collection("medicationReminders").find({ patientId }).sort({ dailyTime: 1 }).toArray(),
    collection("documents").find({ patientId, patientVisible: true, type: "prescription" }).sort({ date: -1, _id: 1 }).toArray(),
  ]);
  return reminders.flatMap((reminder) => {
    const recorded = medicationInstruction(records, reminder.medication);
    return recorded?.dailyTime === reminder.dailyTime && recorded.latest.document._id === reminder.sourceId
      ? [{ ...reminder, ...reminderDue(reminder) }] : [];
  });
}

export async function saveCareTeamQuestion(scope: PatientVisitScope, id: string, plan: { question: string; sourceIds: string[] }) {
  if (scope.actorRole !== "patient") return null;
  const records = await personalRecords(scope);
  if (!records || !plan.sourceIds.length || !plan.sourceIds.every((id) => records.documents.some(({ _id }) => _id === id))) return null;
  const question: CareTeamQuestion = {
    _id: id, patientId: scope.patientId, encounterId: scope.encounterId, actorId: scope.actorId,
    text: plan.question, sourceIds: plan.sourceIds, createdAt: new Date(),
  };
  const saved = await collection("careTeamQuestions").findOneAndUpdate({
    _id: id, encounterId: scope.encounterId, patientId: scope.patientId, actorId: scope.actorId,
  }, { $setOnInsert: question }, { upsert: true, returnDocument: "after" });
  return saved?._id;
}

export async function careTeamInbox(actor: Actor, encounterId: string) {
  const encounter = await staffEncounter(actor, encounterId);
  if (!encounter) return null;
  const questions = await collection("careTeamQuestions").find({ encounterId, patientId: encounter.patientId })
    .sort({ createdAt: -1 }).toArray();
  return questionViews(actor, encounter.patientId, questions);
}

async function questionViews(actor: Actor, patientId: string, questions: CareTeamQuestion[]) {
  return Promise.all(questions.map(async ({ _id, text, createdAt, sourceIds, acknowledgement }) => ({
    id: _id, text, createdAt, acknowledgedAt: acknowledgement?.date,
    sources: (await Promise.all(sourceIds.map((id) => readDocument(actor, id)))).flatMap((document) =>
      document?.patientId === patientId ? [{ id: document._id, title: document.title, date: document.date }] : [],
    ),
  })));
}

export async function patientQuestions(actor: Actor, patientId: string) {
  if (actor.role !== "patient" || !await collection("patients").findOne({ _id: patientId, accountId: actor._id })) return [];
  const questions = await collection("careTeamQuestions").find({ patientId, actorId: actor._id }).sort({ createdAt: -1 }).toArray();
  return questionViews(actor, patientId, questions);
}

export async function acknowledgeQuestion(actor: Actor, encounterId: string, questionId: string) {
  const encounter = await staffEncounter(actor, encounterId);
  if (!encounter) return null;
  const questions = collection("careTeamQuestions");
  const filter = { _id: questionId, encounterId, patientId: encounter.patientId };
  const saved = await questions.findOneAndUpdate({ ...filter, acknowledgement: { $exists: false } }, {
    $set: { acknowledgement: { actorId: actor._id, date: new Date() } },
  }, { projection: { acknowledgement: 1 }, returnDocument: "after" });
  return saved?.acknowledgement ?? (await questions.findOne(filter, { projection: { acknowledgement: 1 } }))?.acknowledgement ?? null;
}
