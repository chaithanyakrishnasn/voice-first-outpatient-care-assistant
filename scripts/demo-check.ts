import { appointmentIntent, slotWindow } from "../src/lib/care/intent";
import { closeDatabase, collection, database, type Role } from "../src/lib/data";
import { verifyPassword } from "../src/lib/password";

async function checkDemo() {
  if (!process.env.MONGODB_DB?.startsWith("wisprbot_demo")) throw new Error("Select a dedicated wisprbot_demo database.");
  const password = process.env.DEMO_ACCOUNT_PASSWORD;
  if (!password) throw new Error("Set DEMO_ACCOUNT_PASSWORD to the demo seed password.");

  const hello = await database().admin().command({ hello: 1 });
  const issues: string[] = [];
  if (!hello.setName && hello.msg !== "isdbgrid") issues.push("Appointment changes require a MongoDB replica set or Atlas.");
  if (!hello.isWritablePrimary && hello.msg !== "isdbgrid") issues.push("Connect to the writable database primary.");

  const demoRoles = { asha: "patient", ravi: "patient", meera: "caregiver", anita: "nurse", dev: "clinician", leela: "clinician" } satisfies Record<string, Role>;
  await Promise.all(Object.entries(demoRoles).map(async ([name, role]) => {
    const account = await collection("accounts").findOne({ email: `${name}@wisprbot.example`, role });
    if (!account || !await verifyPassword(password, account.passwordHash)) issues.push(`Seeded login unavailable for ${name}.`);
  }));
  const assignmentCount = await collection("staffAssignments").countDocuments({
    staffId: { $in: ["clinician-dev", "nurse-anita"] }, encounterId: { $in: ["asha-current", "asha-prior"] }, active: true,
  });
  if (assignmentCount !== 4) issues.push("The Asha demo encounters need the seeded nurse and clinician assignments.");
  const grant = await collection("caregiverGrants").findOne({
    caregiverId: "caregiver-meera", patientId: "asha", active: true, scopes: { $all: ["intake", "records", "booking"] },
  });
  if (!grant) issues.push("The Meera caregiver grant is incomplete.");

  const documents = await collection("documents").find({ patientId: "asha" }).toArray();
  const required = ["asha-lab-a", "asha-lab-b", "asha-note", "asha-allergy", "asha-rx-current", "asha-rx-prior"];
  if (!required.every((id) => documents.some((doc) => doc._id === id && doc.status === "available"))
    || !documents.some((doc) => doc._id === "asha-pending" && doc.status === "pending")
    || !documents.find((doc) => doc._id === "asha-rx-current")?.medications?.some(({ dailyTime }) => dailyTime)) {
    issues.push("The dated source records, pending report, or prescription metadata are incomplete.");
  }

  const friday = appointmentIntent("book next Friday afternoon");
  const window = friday && slotWindow(friday);
  const slots = window?.end ? await collection("slots").find({
    clinicianId: "clinician-dev", startsAt: { $gte: window.start, $lt: window.end },
  }).toArray() : [];
  const available = slots.filter(({ appointmentId }) => appointmentId === null).length;
  if (available < 2 || !slots.some(({ appointmentId }) => appointmentId)) {
    issues.push("The next-Friday demo needs two open slots and one occupied slot. Seed a fresh demo database.");
  }
  for (const issue of issues) console.error(issue);
  if (issues.length) process.exitCode = 1;
  else console.log(`Demo fixtures ready. ${available} open next-Friday slots for Dr. Dev in Asia/Kolkata.`);

  console.log(process.env.WISPR_API_KEY ? "Wispr configured. Live transcription needs a microphone check."
    : "Wispr key absent. Use the editable transcript field.");
  console.log(process.env.GEMINI_API_KEY ? "Gemini configured. Verify translation live."
    : "Gemini key absent. Enter a reviewed patient-language recap manually.");
  console.log(process.env.GOOGLE_CLOUD_PROJECT ? "Google Cloud project configured. Verify playback with local credentials."
    : "Google Cloud project absent. Use the visible readback.");
}

checkDemo().catch(() => {
  console.error("Could not verify the demo. Check the MongoDB connection and demo environment.");
  process.exitCode = 1;
}).finally(closeDatabase);
