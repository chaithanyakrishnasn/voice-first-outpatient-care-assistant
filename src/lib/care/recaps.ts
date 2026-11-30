import { patientVisit, type PatientVisitScope } from "./access";
import { collection, type Actor } from "../data";
import { staffEncounter } from "../intake/service";
import { preferredLocale } from "../locales";
import { interpretTurn, ProviderUnavailable } from "../voice/providers";
import type { RecapView } from "./types";

type SaveRecap = { action: "save"; revision: number; requestId: string; instructions: string; summary?: string; followUpDate?: string; contact: string };
type ShareRecap = { action: "share"; revision: number; requestId: string };

export async function clinicianRecap(actor: Actor, encounterId: string) {
  if (actor.role !== "clinician") return null;
  const encounter = await staffEncounter(actor, encounterId);
  if (!encounter) return null;
  const [patient, draft] = await Promise.all([
    collection("patients").findOne({ _id: encounter.patientId }),
    collection("visitRecaps").findOne({ _id: encounterId, patientId: encounter.patientId }),
  ]);
  return patient ? { encounter, patient: { ...patient, locale: preferredLocale(patient.locale) ?? "en-IN" as const }, draft } : null;
}

export async function updateRecap(actor: Actor, encounterId: string, input: SaveRecap | ShareRecap) {
  const context = await clinicianRecap(actor, encounterId);
  if (!context) return { status: 404 } as const;
  const { patient, draft } = context;
  if (draft?.requestId === input.requestId || draft?.shared?.requestId === input.requestId) {
    return { status: 200, draft } as const;
  }
  if (input.revision !== (draft?.revision ?? 0)) return { status: 409 } as const;

  const recaps = collection("visitRecaps");
  if (input.action === "share") {
    if (!draft?.summary) return { status: 400 } as const;
    if (draft.locale !== patient.locale) return { status: 409 } as const;
    const shared = await recaps.findOneAndUpdate({
      _id: encounterId, patientId: patient._id, revision: input.revision, shared: { $exists: false },
    }, { $set: { shared: { requestId: input.requestId, actorId: actor._id, date: new Date() } } }, { returnDocument: "after" });
    return shared ? { status: 200, draft: shared } as const : { status: 409 } as const;
  }

  let summary = input.summary ?? "";
  const sourceLocale = draft?.instructions === input.instructions ? draft.sourceLocale : actor.locale;
  if (!summary) {
    if (sourceLocale === patient.locale) summary = input.instructions;
    else {
      try {
        const interpretation = await interpretTurn(input.instructions, sourceLocale, patient.locale);
        if (interpretation.intent === "translate") summary = interpretation.translatedText ?? "";
      } catch (error) {
        if (!(error instanceof ProviderUnavailable)) throw error;
      }
    }
  }
  // Recheck assignment after any provider call and before changing the visible revision.
  if (!(await staffEncounter(actor, encounterId))) return { status: 404 } as const;
  const saved = {
    _id: encounterId, patientId: patient._id, revision: input.revision + 1, instructions: input.instructions,
    sourceLocale, summary, locale: patient.locale, contact: input.contact,
    ...(input.followUpDate ? { followUpDate: input.followUpDate } : {}),
    requestId: input.requestId, updatedBy: actor._id,
  };
  if (!draft) {
    try {
      await recaps.insertOne(saved);
      return { status: 200, draft: saved } as const;
    } catch (error) {
      if (!(error instanceof Error) || !("code" in error) || error.code !== 11000) throw error;
      return { status: 409 } as const;
    }
  }
  const updated = await recaps.findOneAndReplace({
    _id: encounterId, patientId: patient._id, revision: input.revision,
    ...(draft.shared ? { "shared.requestId": draft.shared.requestId } : { shared: { $exists: false } }),
  }, saved, { returnDocument: "after" });
  return updated ? { status: 200, draft: updated } as const : { status: 409 } as const;
}

export async function sharedRecap(patientId: string, encounterId?: string) {
  const draft = await collection("visitRecaps").find({
    patientId, ...(encounterId ? { _id: encounterId } : {}), shared: { $exists: true },
  }).sort({ "shared.date": -1 }).limit(1).next();
  if (!draft) return undefined;
  const encounter = await collection("encounters").findOne({ _id: draft._id, patientId });
  return encounter ? {
    encounterId: encounter._id, encounterDate: encounter.date.toISOString(), revision: draft.revision,
    locale: draft.locale, summary: draft.summary, followUpDate: draft.followUpDate, contact: draft.contact,
  } satisfies RecapView : undefined;
}

export async function visitRecapForPatient(scope: PatientVisitScope) {
  if (scope.actorRole !== "patient" || !await patientVisit(scope, "records")) return undefined;
  return sharedRecap(scope.patientId, scope.encounterId);
}
