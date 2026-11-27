import { patientVisit, type PatientVisitScope } from "../care/access";
import { collection, isStaff, type Actor, type IntakeSubmission, type Locale } from "../data";
import type { Exchange } from "../voice/contracts";
import { intakeSections } from "./draft";

export async function submitIntake(scope: PatientVisitScope & { id: string }, locale: Locale, revision: number, exchanges: Exchange[]) {
  const { id: intakeId, actorId, actorRole, patientId, encounterId } = scope;
  const current = exchanges.at(-1)?.intake;
  if (!await patientVisit(scope, "intake") || !current) return null;
  const reporter = await collection("accounts").findOne({ _id: actorId, role: actorRole });
  if (!reporter) return null;
  const transcript = exchanges.flatMap(({ reviewedText, generatedText }) =>
    reviewedText ? [{ reviewedText, ...(generatedText ? { generatedText } : {}) }] : []);
  const intake: IntakeSubmission = {
    _id: intakeId, actorId, reporter: { name: reporter.name, role: actorRole }, patientId, encounterId, locale, revision, submittedAt: new Date(),
    draft: current, transcript,
    clinicalDraft: { revision: 1, text: [`${actorRole === "caregiver" ? "Caregiver observations" : "Patient report"} · ${reporter.name}`, ...intakeSections(current, "en-IN").map(({ label, text }) => `${label}: ${text}`)].join("\n") },
  };
  // The same graph confirmation can be resumed after the database write.
  const saved = await collection("intakeSubmissions").findOneAndUpdate({ _id: intakeId }, {
    $setOnInsert: intake,
  }, { upsert: true, returnDocument: "after" });
  return saved?.revision === revision ? saved._id : null;
}

export async function staffEncounter(actor: Pick<Actor, "_id" | "role">, encounterId: string) {
  if (!isStaff(actor)) return null;
  const assignment = await collection("staffAssignments").findOne({ staffId: actor._id, encounterId, active: true });
  if (!assignment) return null;
  return collection("encounters").findOne({ _id: encounterId });
}

export async function encounterIntakes(actor: Actor, encounterId: string) {
  const encounter = await staffEncounter(actor, encounterId);
  if (!encounter) return null;
  const [patient, intakes] = await Promise.all([
    collection("patients").findOne({ _id: encounter.patientId }),
    collection("intakeSubmissions").find({ encounterId, patientId: encounter.patientId }).sort({ submittedAt: -1 }).toArray(),
  ]);
  return { encounter, patient, intakes };
}

export async function intakeBriefing(actor: Actor, encounterId: string) {
  const encounter = await staffEncounter(actor, encounterId);
  if (!encounter) return null;
  const assignments = await collection("staffAssignments").find({ staffId: actor._id, active: true }).toArray();
  const previous = await collection("encounters").find({
    patientId: encounter.patientId, date: { $lt: encounter.date },
    _id: { $in: assignments.map(({ encounterId }) => encounterId) },
  }).sort({ date: -1, _id: 1 }).toArray();
  const sources = await collection("documents").find({
    patientId: encounter.patientId, status: "available",
    encounterId: { $in: [encounterId, ...previous.map(({ _id }) => _id)] },
    type: { $in: ["allergy", "prescription", "report"] },
  }).sort({ date: -1, _id: 1 }).project<{ _id: string; title: string; date: Date; type: string }>({
    title: 1, date: 1, type: 1,
  }).toArray();
  return { lastVisit: previous[0], sources };
}

export type ClinicalReview = { requestId: string; revision: number } & (
  { action: "save"; text: string } | { action: "approve" }
);

export async function reviewClinicalDraft(actor: Actor, intakeId: string, input: ClinicalReview) {
  if (actor.role !== "clinician") return { status: 404 } as const;
  const submissions = collection("intakeSubmissions");
  const intake = await submissions.findOne({ _id: intakeId });
  if (!intake) return { status: 404 } as const;
  const encounter = await staffEncounter(actor, intake.encounterId);
  if (!encounter || encounter.patientId !== intake.patientId) return { status: 404 } as const;
  if (intake.clinicalNote?.requestId === input.requestId || intake.draftRequestId === input.requestId) {
    return { status: 200, intake } as const;
  }
  if (intake.clinicalNote || intake.clinicalDraft.revision !== input.revision) return { status: 409 } as const;
  const updated = await submissions.findOneAndUpdate({
    _id: intakeId, patientId: encounter.patientId, encounterId: encounter._id,
    "clinicalDraft.revision": input.revision, clinicalNote: { $exists: false },
  }, {
    $set: input.action === "save"
      ? { clinicalDraft: { revision: input.revision + 1, text: input.text }, draftRequestId: input.requestId }
      : { clinicalNote: { ...intake.clinicalDraft, approvedBy: actor._id, approvedAt: new Date(), requestId: input.requestId } },
  }, { returnDocument: "after" });
  if (updated) return { status: 200, intake: updated } as const;
  const current = await submissions.findOne({ _id: intakeId });
  if (current && (current.clinicalNote?.requestId === input.requestId || current.draftRequestId === input.requestId)) {
    return { status: 200, intake: current } as const;
  }
  return { status: 409 } as const;
}

export async function intakeReceipts(actor: Actor, patientId: string, encounterIds: string[]) {
  if (actor.role !== "patient" && actor.role !== "caregiver") return [];
  const actorRole = actor.role;
  const allowed = (await Promise.all(encounterIds.map(async (encounterId) =>
    await patientVisit({ actorId: actor._id, actorRole, patientId, encounterId }, "intake") ? encounterId : null,
  ))).filter((id) => id !== null);
  return collection("intakeSubmissions").find({ actorId: actor._id, patientId, encounterId: { $in: allowed } })
    .project<{ _id: string; encounterId: string; submittedAt: Date }>({ encounterId: 1, submittedAt: 1 })
    .sort({ submittedAt: -1 }).toArray();
}
