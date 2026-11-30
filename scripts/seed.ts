import { appointmentIntent } from "../src/lib/care/intent";
import { closeDatabase, collection, type Account, type ClinicalDocument } from "../src/lib/data";
import { hashPassword } from "../src/lib/password";

async function seed() {
  const name = process.env.MONGODB_DB;
  if (!name?.startsWith("wisprbot_demo")) throw new Error("Use a dedicated database named wisprbot_demo or prefixed with wisprbot_demo.");
  const password = process.env.DEMO_ACCOUNT_PASSWORD;
  if (!password || password.length < 12 || password.length > 256) throw new Error("Set DEMO_ACCOUNT_PASSWORD to 12–256 characters.");

  const accounts: Omit<Account, "passwordHash">[] = [
    { _id: "patient-asha", email: "asha@wisprbot.example", name: "Asha Rao", role: "patient", locale: "hi-IN" },
    { _id: "patient-ravi", email: "ravi@wisprbot.example", name: "Ravi Sen", role: "patient", locale: "en-IN" },
    { _id: "caregiver-meera", email: "meera@wisprbot.example", name: "Meera Rao", role: "caregiver", locale: "hi-IN" },
    { _id: "nurse-anita", email: "anita@wisprbot.example", name: "Anita Joseph", role: "nurse", locale: "kn-IN" },
    { _id: "clinician-dev", email: "dev@wisprbot.example", name: "Dr. Dev Kumar", role: "clinician", locale: "en-IN" },
    { _id: "clinician-leela", email: "leela@wisprbot.example", name: "Dr. Leela Nair", role: "clinician", locale: "kn-IN" },
  ];
  await collection("accounts").createIndex({ email: 1 }, { unique: true });
  await collection("intakeSubmissions").createIndex({ encounterId: 1, submittedAt: -1 });
  await collection("transcriptions").createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
  await collection("sessions").createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
  await collection("patients").createIndex({ accountId: 1 }, { unique: true });
  await collection("staffAssignments").createIndex({ staffId: 1, encounterId: 1 }, { unique: true });
  await collection("caregiverGrants").createIndex({ caregiverId: 1, patientId: 1 }, { unique: true });
  await collection("documents").createIndex({ patientId: 1, encounterId: 1, date: -1 });
  await collection("slots").createIndex({ clinicianId: 1, startsAt: 1 });
  await collection("appointments").createIndex({ patientId: 1, status: 1 });
  await collection("medicationReminders").createIndex({ patientId: 1 });
  await collection("careTeamQuestions").createIndex({ encounterId: 1, createdAt: -1 });
  await collection("visitRecaps").createIndex({ patientId: 1, "shared.date": -1 });
  await collection("appointments").createIndex({ slotId: 1 }, {
    unique: true, partialFilterExpression: { status: "booked" },
  });

  await Promise.all(accounts.map(async (account) => {
    const passwordHash = await hashPassword(password);
    await collection("accounts").replaceOne({ _id: account._id }, { ...account, passwordHash }, { upsert: true });
  }));
  await collection("patients").bulkWrite([
    { _id: "asha", accountId: "patient-asha", name: "Asha Rao", locale: "hi-IN" as const },
    { _id: "ravi", accountId: "patient-ravi", name: "Ravi Sen", locale: "en-IN" as const },
  ].map((document) => ({ replaceOne: { filter: { _id: document._id }, replacement: document, upsert: true } })));
  await collection("caregiverGrants").replaceOne({ _id: "meera-asha" }, {
    caregiverId: "caregiver-meera", patientId: "asha", active: true, scopes: ["intake", "booking", "records"],
  }, { upsert: true });

  const visits = [
    { _id: "asha-current", patientId: "asha", clinicianId: "clinician-dev", date: new Date("2026-11-25T04:30:00Z"), reason: "Follow-up consultation" },
    { _id: "asha-prior", patientId: "asha", clinicianId: "clinician-dev", date: new Date("2026-11-18T04:30:00Z"), reason: "Previous consultation" },
    { _id: "ravi-current", patientId: "ravi", clinicianId: "clinician-leela", date: new Date("2026-11-24T05:30:00Z"), reason: "Routine review" },
  ];
  await collection("encounters").bulkWrite(visits.map((document) =>
    ({ replaceOne: { filter: { _id: document._id }, replacement: document, upsert: true } })));
  const assignments = visits.flatMap(({ _id: encounterId, clinicianId, patientId }) =>
    (patientId === "asha" ? [clinicianId, "nurse-anita"] : [clinicianId]).map((staffId) => ({
      _id: `${staffId}/${encounterId}`, staffId, encounterId, active: true,
    })));
  await collection("staffAssignments").bulkWrite(assignments.map((document) =>
    ({ replaceOne: { filter: { _id: document._id }, replacement: document, upsert: true } })));

  const documents: ClinicalDocument[] = [
    { _id: "asha-lab-a", patientId: "asha", encounterId: "asha-prior", date: visits[1].date, title: "Laboratory report A", type: "report", status: "available", patientVisible: true, sections: [{ label: "Result", text: "Fictional sample report A." }] },
    { _id: "asha-lab-b", patientId: "asha", encounterId: "asha-prior", date: visits[1].date, title: "Laboratory report B", type: "report", status: "available", patientVisible: true, sections: [{ label: "Result", text: "Fictional sample report B." }] },
    { _id: "asha-pending", patientId: "asha", encounterId: "asha-current", date: visits[0].date, title: "Pending laboratory report", type: "report", status: "pending", patientVisible: true, sections: [] },
    { _id: "asha-note", patientId: "asha", encounterId: "asha-prior", date: visits[1].date, title: "Approved visit note", type: "visit-note", status: "available", patientVisible: true, sections: [{ label: "Follow-up", text: "Contact the demo clinic to arrange a follow-up visit." }] },
    { _id: "asha-allergy", patientId: "asha", encounterId: "asha-prior", date: visits[1].date, title: "Staff allergy record", type: "allergy", status: "available", patientVisible: false, sections: [{ label: "Recorded allergy", text: "Fictional allergy entry for briefing verification." }] },
    { _id: "asha-rx-prior", patientId: "asha", encounterId: "asha-prior", date: visits[1].date, title: "Prior prescription", type: "prescription", status: "available", patientVisible: true, medications: [{ name: "Demo medicine A", instructions: "Fictional example instruction: morning." }], sections: [{ label: "Demo medicine A", text: "Fictional example instruction: morning." }] },
    { _id: "asha-rx-current", patientId: "asha", encounterId: "asha-current", date: visits[0].date, title: "Recent prescription", type: "prescription", status: "available", patientVisible: true, medications: [
      { name: "Demo medicine A", instructions: "Fictional example instruction: evening." },
      { name: "Demo medicine B", instructions: "Fictional example instruction: daily at 08:00 IST.", dailyTime: "08:00" },
    ], sections: [{ label: "Demo medicine A", text: "Fictional example instruction: evening." },
      { label: "Demo medicine B", text: "Fictional example instruction: daily at 08:00 IST." }] },
    { _id: "ravi-lab", patientId: "ravi", encounterId: "ravi-current", date: visits[2].date, title: "Routine review report", type: "report", status: "available", patientVisible: true, sections: [{ label: "Result", text: "Fictional sample report for a second patient." }] },
  ];
  await collection("documents").bulkWrite(documents.map((document) =>
    ({ replaceOne: { filter: { _id: document._id }, replacement: document, upsert: true } })));

  const nextFriday = new Date(`${appointmentIntent("book Friday")!.date}T00:00:00Z`);
  const slots = [8, 9, 10].map((hour, index) => {
    const startsAt = new Date(nextFriday);
    startsAt.setUTCHours(hour, 30, 0, 0);
    return {
      _id: `dev-slot-${index + 1}`, clinicianId: "clinician-dev", startsAt,
      endsAt: new Date(startsAt.getTime() + 30 * 60_000), location: "Demo Clinic",
      appointmentId: index === 1 ? "ravi-competing-slot" : null,
    };
  });
  await collection("slots").bulkWrite(slots.map(({ _id, ...slot }) =>
    ({ updateOne: { filter: { _id }, update: { $setOnInsert: slot }, upsert: true } })));
  await collection("appointments").updateOne({ _id: "ravi-competing-slot" }, {
    $setOnInsert: { patientId: "ravi", slotId: "dev-slot-2", status: "booked" },
  }, { upsert: true });
  console.log("Seeded WisprBot fictional fixtures.");
}

seed().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Demo seed failed.");
  process.exitCode = 1;
}).finally(closeDatabase);
