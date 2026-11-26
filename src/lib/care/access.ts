import type { ClientSession } from "mongodb";
import { collection, type Role } from "../data";

export interface PatientVisitScope {
  actorId: string;
  actorRole: "patient" | "caregiver";
  patientId: string;
  encounterId: string;
}

export type GrantScope = "intake" | "records" | "booking";

export function isPatientActor(role: Role): role is PatientVisitScope["actorRole"] {
  return role === "patient" || role === "caregiver";
}

export async function patientVisit(scope: PatientVisitScope, permission: GrantScope, session?: ClientSession) {
  const { actorId, actorRole, patientId, encounterId } = scope;
  const options = { session };
  const patient = await collection("patients").findOne({
    _id: patientId, ...(actorRole === "patient" ? { accountId: actorId } : {}),
  }, options);
  if (!patient) return null;
  if (actorRole === "caregiver" && !await collection("caregiverGrants").findOne({
    caregiverId: actorId, patientId, active: true, scopes: permission,
  }, options)) return null;
  const encounter = await collection("encounters").findOne({ _id: encounterId, patientId }, options);
  return encounter ? { patient, encounter } : null;
}
