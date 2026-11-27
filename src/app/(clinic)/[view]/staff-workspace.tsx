import Link from "next/link";
import type { Actor } from "../../../lib/data";
import { formatDate, formatTime } from "../../../lib/format";
import type { getWorkspace } from "../../../lib/workspace";
import { getUi } from "../../ui-server";
import { Chip, ContextBar, EmptyState, PageHeader, RecordRow } from "../_components/ui";

type Workspace = NonNullable<Awaited<ReturnType<typeof getWorkspace>>>;

export default async function StaffWorkspace({ actor, workspace }: { actor: Actor; workspace: Workspace }) {
  const { t, locale } = await getUi();
  const { patients, selectedPatient, selectedEncounter, encounters, documents, schedule, confirmedIntakeEncounterIds } = workspace;
  const nurse = actor.role === "nurse";
  const workspacePath = `/${actor.role}`;
  const handoffLabel = nurse ? t("Open nurse handoff") : t("Open clinician briefing");
  const intakeChip = (encounterId: string) => confirmedIntakeEncounterIds.includes(encounterId)
    ? <Chip tone="success">{t("Confirmed intake available")}</Chip>
    : <Chip tone="neutral">{t("Waiting for intake")}</Chip>;
  const days = new Map<string, typeof schedule>();
  for (const slot of schedule) {
    const day = formatDate(slot.startsAt, locale);
    days.set(day, [...(days.get(day) ?? []), slot]);
  }
  const voiceHref = (surface: "consultation" | "record-search") => ({
    pathname: "/voice", query: { surface, patientId: selectedPatient?._id, encounterId: selectedEncounter?._id },
  });

  return <>
    <PageHeader eyebrow={nurse ? t("Nurse") : t("Clinician")} title={t(nurse ? "Nurse workspace" : "Clinician workspace")}
      lede={t("Review your assigned encounters and their records.")} />
    <div className="split split--start">
      <section className="card" aria-labelledby="encounter-queue">
        <div className="section-title">
          <h2 id="encounter-queue">{t("Assigned encounters")}</h2>
          <span className="badge-count" aria-hidden="true">{encounters.length}</span>
        </div>
        {!encounters.length ? <EmptyState>{t("No visits available.")}</EmptyState> : <ul className="item-list">
          {encounters.map((encounter) => {
            const selected = selectedEncounter?._id === encounter._id;
            return <li key={encounter._id} className={`queue-row${selected ? " is-selected" : ""}`}>
              <Link href={{ pathname: workspacePath, query: { patientId: encounter.patientId, encounterId: encounter._id } }}
                aria-current={selected ? "page" : undefined}>
                {patients.find(({ _id }) => _id === encounter.patientId)?.name}
              </Link>
              <span>{encounter.reason} · {formatDate(encounter.date, locale)}</span>
              {intakeChip(encounter._id)}
              <Link className="small-link" href={`/handoff/${encounter._id}`}>{handoffLabel}</Link>
            </li>;
          })}
        </ul>}
      </section>

      <div className="stack">
        {selectedEncounter && selectedPatient ? <>
          <ContextBar name={selectedPatient.name} meta={<>{selectedEncounter.reason} · {formatDate(selectedEncounter.date, locale)}</>}
            chips={intakeChip(selectedEncounter._id)} />
          <div className="tool-grid">
            <Link className="tool-card" href={voiceHref("consultation")}>
              <strong>{t("Consultation translation")}</strong>
              <span>{t("Two-way spoken translation with review before each turn.")}</span>
            </Link>
            <Link className="tool-card" href={voiceHref("record-search")}>
              <strong>{t("Search patient records by voice")}</strong>
              <span>{t("Find reports and notes within this patient’s record.")}</span>
            </Link>
          </div>
          <section className="card" aria-labelledby="encounter-records">
            <div className="section-title">
              <h2 id="encounter-records">{locale === "en-IN" ? `Records for ${selectedPatient.name}` : `${t("Records")} · ${selectedPatient.name}`}</h2>
            </div>
            {documents.length === 0 ? <EmptyState>{t("No records available for this view.")}</EmptyState> : <ul className="record-list" role="list">
              {documents.map((document) => <li key={document._id}>
                <RecordRow href={`/documents/${document._id}`} title={document.title} meta={<>
                  <time dateTime={document.date.toISOString()}>{formatDate(document.date, locale)}</time>
                  {document.status === "pending" && <span className="status-pending">{t("Pending")}</span>}
                </>} />
              </li>)}
            </ul>}
          </section>
        </> : <EmptyState>{t("Select an encounter to see its records and tools.")}</EmptyState>}

        {actor.role === "clinician" && <section className="card" aria-labelledby="clinician-schedule">
          <h2 id="clinician-schedule">{t("Schedule")}</h2>
          {schedule.length === 0 ? <EmptyState>{t("No slots available.")}</EmptyState> : [...days].map(([day, slots]) =>
            <div className="agenda-day" key={day}>
              <h3>{day}</h3>
              <ul className="item-list">
                {slots.map((slot) => <li key={slot._id} className="agenda-slot">
                  <strong><time dateTime={slot.startsAt.toISOString()}>{formatTime(slot.startsAt, locale)}</time></strong>
                  <span className={slot.booked ? "slot-booked" : "slot-open"}>{slot.location} · {slot.booked ? t("Booked") : t("Available")}</span>
                </li>)}
              </ul>
            </div>)}
        </section>}
      </div>
    </div>
    <section className="help-footer" aria-labelledby="workspace-help">
      <div>
        <h2 id="workspace-help">{t("Help")}</h2>
        <p>{t("Try a practice conversation to check microphone and language settings before a consultation.")}</p>
      </div>
      <Link className="action-link ghost" href="/voice">{t("Open voice practice")}</Link>
    </section>
  </>;
}
