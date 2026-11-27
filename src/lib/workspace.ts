import type { GrantScope } from "./care/access";
import { collection, isStaff, type Actor } from "./data";

async function assignedEncounterIds(staffId: string) {
  const assignments = await collection("staffAssignments").find({ staffId, active: true }).toArray();
  return assignments.map(({ encounterId }) => encounterId);
}

export async function getWorkspace(
  actor: Actor, requestedPatientId?: string, requestedEncounterId?: string, options?: { recentPatientRecords?: boolean },
) {
  if (isStaff(actor)) {
    const assignedIds = await assignedEncounterIds(actor._id);
    const encounters = await collection("encounters").find({ _id: { $in: assignedIds } }).sort({ date: -1 }).toArray();
    const patientIds = [...new Set(encounters.map(({ patientId }) => patientId))];
    if (requestedPatientId && !patientIds.includes(requestedPatientId)) return null;
    const selectedEncounter = encounters.find(({ _id, patientId }) =>
      (!requestedEncounterId || requestedEncounterId === _id) && (!requestedPatientId || requestedPatientId === patientId));
    if (requestedEncounterId && !selectedEncounter) return null;
    const [patients, documents, schedule, confirmedIntakeEncounterIds] = await Promise.all([
      collection("patients").find({ _id: { $in: patientIds } }).toArray(),
      selectedEncounter ? listDocuments(selectedEncounter.patientId, [selectedEncounter._id], false) : [],
      actor.role === "clinician" ? collection("slots").find({ clinicianId: actor._id }).sort({ startsAt: 1 }).toArray() : [],
      collection("intakeSubmissions").distinct("encounterId", { encounterId: { $in: assignedIds } }),
    ]);
    return {
      encounters, patients, selectedEncounter, documents, confirmedIntakeEncounterIds, patientScopes: [] as GrantScope[],
      schedule: schedule.map(({ _id, startsAt, endsAt, location, appointmentId }) =>
        ({ _id, startsAt, endsAt, location, booked: Boolean(appointmentId) })),
      selectedPatient: patients.find(({ _id }) => _id === selectedEncounter?.patientId),
    };
  }

  const grants = actor.role === "caregiver"
    ? await collection("caregiverGrants").find({ caregiverId: actor._id, active: true }).toArray()
    : [];
  const patients = await collection("patients").find(actor.role === "patient"
    ? { accountId: actor._id }
    : { _id: { $in: grants.map(({ patientId }) => patientId) } }).sort({ name: 1 }).toArray();
  const selectedPatient = requestedPatientId ? patients.find(({ _id }) => _id === requestedPatientId) : patients[0];
  if (requestedPatientId && !selectedPatient) return null;

  const patientScopes: GrantScope[] = actor.role === "patient" ? ["intake", "booking", "records"]
    : grants.find(({ patientId }) => patientId === selectedPatient?._id)?.scopes ?? [];
  const canRead = patientScopes.includes("records");
  const encounters = selectedPatient && patientScopes.length
    ? await collection("encounters").find({ patientId: selectedPatient._id }).sort({ date: -1 }).toArray()
    : [];
  if (!canRead) for (const encounter of encounters) encounter.reason = "Clinic visit";
  const selectedEncounter = requestedEncounterId ? encounters.find(({ _id }) => _id === requestedEncounterId) : undefined;
  if (requestedEncounterId && !selectedEncounter) return null;
  const recentPatientRecords = actor.role === "patient" && options?.recentPatientRecords;
  const documents = canRead && selectedPatient
    ? await listDocuments(
      selectedPatient._id,
      selectedEncounter && !recentPatientRecords ? [selectedEncounter._id] : encounters.map(({ _id }) => _id),
      true, recentPatientRecords ? 3 : undefined,
    )
    : [];
  return { patients, selectedPatient, selectedEncounter, encounters, documents, patientScopes, schedule: [], confirmedIntakeEncounterIds: [] as string[] };
}

function listDocuments(patientId: string, encounterIds: string[], patientVisible: boolean, limit = 0) {
  return collection("documents").find({
    patientId,
    encounterId: { $in: encounterIds },
    ...(patientVisible ? { patientVisible: true } : {}),
  }).project<{ _id: string; title: string; date: Date; status: string }>({
    title: 1, date: 1, status: 1,
  }).sort({ date: -1, _id: 1 }).limit(limit).toArray();
}

export async function readDocument(actor: Actor, documentId: string) {
  const document = await collection("documents").findOne({ _id: documentId });
  if (!document) return null;
  const encounter = await collection("encounters").findOne({ _id: document.encounterId, patientId: document.patientId });
  if (!encounter) return null;

  if (isStaff(actor)) {
    const assignment = await collection("staffAssignments").findOne({
      staffId: actor._id, encounterId: encounter._id, active: true,
    });
    if (!assignment) return null;
  } else {
    if (!document.patientVisible) return null;
    const access = actor.role === "patient"
      ? await collection("patients").findOne({ _id: document.patientId, accountId: actor._id })
      : await collection("caregiverGrants").findOne({
        caregiverId: actor._id, patientId: document.patientId, active: true, scopes: "records",
      });
    if (!access) return null;
  }

  return { ...document, sections: document.status === "available" ? document.sections : [] };
}
