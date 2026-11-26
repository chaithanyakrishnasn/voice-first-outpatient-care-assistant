import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { patientReminders } from "../../../lib/records/service";
import { isStaff } from "../../../lib/data";
import { formatDate, formatDateTime } from "../../../lib/format";
import { currentActor } from "../../../lib/session";
import { getWorkspace } from "../../../lib/workspace";

const titles = {
  patient: "Patient portal",
  caregiver: "Caregiver workspace",
  nurse: "Nurse workspace",
  clinician: "Clinician workspace",
};

type WorkspaceProps = {
  params: Promise<{ view: string }>;
  searchParams: Promise<{ patientId?: string | string[]; encounterId?: string | string[] }>;
};

export default async function WorkspacePage({ params, searchParams }: WorkspaceProps) {
  const actor = await currentActor();
  if (!actor) redirect("/login");
  const { view } = await params;
  if (view !== actor.role) notFound();
  const { patientId, encounterId } = await searchParams;
  if (Array.isArray(patientId) || Array.isArray(encounterId)) notFound();
  const workspace = await getWorkspace(actor, patientId, encounterId);
  if (!workspace) notFound();
  const { patients, selectedPatient, selectedEncounter, encounters, documents, schedule, confirmedIntakeEncounterIds, patientScopes } = workspace;
  const staff = isStaff(actor);
  const reminders = actor.role === "patient" && selectedPatient ? await patientReminders(actor, selectedPatient._id) : [];
  const workspacePath = `/${actor.role}`;

  return (
    <>
      <h1>{titles[actor.role]}</h1>
      <p>{staff ? "Review your assigned encounters and their records." : selectedPatient ? `Viewing records for ${selectedPatient.name}.` : "Choose a patient to get started."}</p>
      <Link href={{ pathname: "/voice", query: { patientId: selectedPatient?._id, encounterId: selectedEncounter?._id } }}>
        Open voice practice
      </Link>
      <div className="workspace-grid">
        <section className="card">
          {actor.role === "caregiver" && <>
            <h2>Patients you support</h2>
            {patients.length === 0 && <p>No active caregiver grants.</p>}
            <ul className="item-list">
              {patients.map((patient) => <li key={patient._id}>
                <Link href={{ pathname: workspacePath, query: { patientId: patient._id } }} aria-current={selectedPatient?._id === patient._id ? "page" : undefined}>
                  {patient.name}
                </Link>
              </li>)}
            </ul>
          </>}
          <h2>{staff ? "Assigned encounters" : "Visits"}</h2>
          {encounters.length === 0 && <p>No visits available.</p>}
          <ul className="item-list">
            {encounters.map((encounter) => (
              <li key={encounter._id}>
                <Link href={{ pathname: workspacePath, query: { patientId: encounter.patientId, encounterId: encounter._id } }}
                  aria-current={selectedEncounter?._id === encounter._id ? "page" : undefined}>
                  {staff ? patients.find(({ _id }) => _id === encounter.patientId)?.name : encounter.reason}
                </Link>
                {patientScopes.includes("intake") && <Link href={{ pathname: "/voice", query: {
                  surface: "intake", patientId: encounter.patientId, encounterId: encounter._id,
                } }}>Check in for {encounter.reason.toLowerCase()}</Link>}
                {patientScopes.includes("booking") && <Link href={{ pathname: "/voice", query: {
                  surface: "follow-up", patientId: encounter.patientId, encounterId: encounter._id,
                } }}>Visit recap and appointments · {encounter.reason}</Link>}
                {patientScopes.includes("records") && <Link href={{ pathname: "/voice", query: {
                  surface: "personal-records", patientId: encounter.patientId, encounterId: encounter._id,
                } }}>Records and prescriptions · {encounter.reason}</Link>}
                {staff && <Link href={`/handoff/${encounter._id}`}>{actor.role === "nurse" ? "Open nurse handoff" : "Open clinician briefing"}</Link>}
                {staff && confirmedIntakeEncounterIds.includes(encounter._id) && <span>Confirmed intake available</span>}
                <span>{staff && `${encounter.reason} · `}{formatDate(encounter.date)}</span>
              </li>
            ))}
          </ul>
        </section>
        <section className="card">
          {staff && selectedEncounter && selectedPatient && <div className="voice-actions staff-tools">
            <Link href={{ pathname: "/voice", query: {
              surface: "consultation", patientId: selectedPatient._id, encounterId: selectedEncounter._id,
            } }}>Consultation translation</Link>
            <Link href={{ pathname: "/voice", query: {
              surface: "record-search", patientId: selectedPatient._id, encounterId: selectedEncounter._id,
            } }}>Search patient records by voice</Link>
          </div>}
          <h2>{selectedPatient ? `Records for ${selectedPatient.name}` : "Records"}</h2>
          {selectedEncounter && <p>{selectedEncounter.reason} · {formatDate(selectedEncounter.date)}</p>}
          {documents.length === 0 && <p>No records available for this view.</p>}
          <ul className="item-list">
            {documents.map((document) => (
              <li key={document._id}>
                <Link href={`/documents/${document._id}`}>{document.title}</Link>
                <span>{formatDate(document.date)}{document.status === "pending" && " · Pending"}</span>
              </li>
            ))}
          </ul>
        </section>
        {actor.role === "patient" && <section className="card">
          <h2>Medication reminders</h2>
          {!reminders.length && <p>No active reminders.</p>}
          <ul className="item-list">
            {reminders.map((reminder) => <li key={reminder._id}>
              <strong>{reminder.medication}</strong>
              <span>{reminder.due ? "Due today" : "Next reminder"} · {formatDateTime(reminder.scheduledAt)} IST</span>
              <Link href={`/documents/${reminder.sourceId}`}>Source prescription</Link>
            </li>)}
          </ul>
        </section>}
        {actor.role === "clinician" && <section className="card">
          <h2>Schedule</h2>
          {schedule.length === 0 && <p>No slots available.</p>}
          <ul className="item-list">
            {schedule.map((slot) => <li key={slot._id}><strong>{formatDateTime(slot.startsAt)}</strong>
              <span>{slot.location} · {slot.booked ? "Booked" : "Available"}</span></li>)}
          </ul>
        </section>}
      </div>
    </>
  );
}
