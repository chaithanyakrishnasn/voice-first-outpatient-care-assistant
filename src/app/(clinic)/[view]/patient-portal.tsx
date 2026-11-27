import Link from "next/link";
import { patientAppointments } from "../../../lib/care/appointments";
import type { Actor } from "../../../lib/data";
import { formatDate, formatDateTime } from "../../../lib/format";
import { intakeReceipts } from "../../../lib/intake/service";
import { patientQuestions, patientReminders } from "../../../lib/records/service";
import type { getWorkspace } from "../../../lib/workspace";
import { getUi } from "../../ui-server";
import { Chip, PageHeader, RecordRow } from "../_components/ui";
import styles from "./patient-portal.module.css";

type Workspace = NonNullable<Awaited<ReturnType<typeof getWorkspace>>>;

export default async function PatientPortal({ actor, workspace }: { actor: Actor; workspace: Workspace }) {
  const { locale, t } = await getUi();
  const { selectedPatient, selectedEncounter, encounters, documents } = workspace;
  const patientId = selectedPatient?._id;
  const latest = encounters[0];
  const visit = selectedEncounter ?? latest;
  const viewingOlderVisit = visit?._id !== latest?._id;
  const otherVisits = encounters.filter(({ _id }) => _id !== visit?._id && (!viewingOlderVisit || _id !== latest._id));
  const [appointments, reminders, questions, receipts] = patientId ? await Promise.all([
    patientAppointments(patientId),
    patientReminders(actor, patientId),
    patientQuestions(actor, patientId),
    intakeReceipts(actor, patientId, encounters.map(({ _id }) => _id)),
  ]) : [[], [], [], []] as const;
  const nextAppointment = appointments[0];
  const checkInSent = receipts.some(({ encounterId }) => encounterId === visit?._id);
  const voiceHref = (surface: "intake" | "follow-up" | "personal-records", encounterId: string) => ({
    pathname: "/voice", query: { surface, patientId, encounterId },
  });
  const date = (value: Date) => <time dateTime={value.toISOString()}>{formatDate(value, locale)}</time>;
  const dateTime = (value: Date) => <time dateTime={value.toISOString()}>{formatDateTime(value, locale)} IST</time>;

  return (
    <div className={styles.portal}>
      <PageHeader eyebrow={t("Patient portal")} title={t("Welcome, {name}").replace("{name}", () => selectedPatient?.name ?? actor.name)}
        lede={t("Check in before your visit, read your care team’s instructions, and keep track of records and appointments.")} />

      <section className={styles.hero} aria-labelledby="portal-visit">
        {visit ? <>
          <div className={styles.heroMain}>
            <div className={styles.heroText}>
              <p className="eyebrow">{t(selectedEncounter ? "Selected visit" : "Most recent visit")}</p>
              <h2 id="portal-visit">{visit.reason}</h2>
              <p className={styles.visitMeta}>
                {date(visit.date)}
                {checkInSent && <Chip tone="success">{t("Check-in sent")}</Chip>}
              </p>
              <p className={styles.nextStep}>{t(checkInSent
                ? "Your care team has your check-in. When your clinician shares the visit recap, you can read it and book a follow-up here."
                : "Next step: tell your care team why you’re visiting. You can review every detail before it’s sent.")}</p>
            </div>
            <div className={styles.heroActions}>
              {!checkInSent && <Link className="action-link" href={voiceHref("intake", visit._id)}>{t("Check in")}</Link>}
              <Link className={checkInSent ? "action-link" : "action-link secondary"} href={voiceHref("follow-up", visit._id)}>
                {t("View recap and appointments")}
              </Link>
            </div>
          </div>
          {(viewingOlderVisit || otherVisits.length > 0) && <div className={styles.visitChoices}>
            {viewingOlderVisit && <Link className="back-link" href={{ pathname: "/patient", query: { patientId } }}>
              <span aria-hidden="true">←</span>{t("Back to most recent visit")}
            </Link>}
            {otherVisits.length > 0 && <details>
              <summary>{t("Other visits")}</summary>
              <ul className={styles.visitList} role="list">
                {otherVisits.map((other) => <li key={other._id}>
                  <Link href={{ pathname: "/patient", query: { patientId, encounterId: other._id } }}>
                    <span>{other.reason}</span>{date(other.date)}
                  </Link>
                </li>)}
              </ul>
            </details>}
          </div>}
        </> : <>
          <h2 id="portal-visit">{t("Most recent visit")}</h2>
          <p>{t("No visits available.")}</p>
        </>}
      </section>

      <div className={styles.columns}>
        <section className={styles.updates} aria-labelledby="portal-activity">
          <h2 id="portal-activity">{t("Care updates")}</h2>
          <div className={styles.tiles}>
            <div className={`card ${styles.tile}`}>
              <h3>{t("Next appointment")}</h3>
              {nextAppointment ? <>
                <p className={styles.appointmentTime}>{dateTime(new Date(nextAppointment.slot.startsAt))}</p>
                <p>{nextAppointment.slot.clinician} · {nextAppointment.slot.location}</p>
                {visit && <Link href={{ ...voiceHref("follow-up", visit._id), hash: "upcoming-appointments" }}>{t("Manage appointment")}</Link>}
              </> : <p>{t("No upcoming appointments.")}</p>}
            </div>
            <div className={`card ${styles.tile}`}>
              <h3>{t("Medication reminders")}</h3>
              {reminders.length ? <ul className={styles.activityList} role="list">
                {reminders.map((reminder) => <li key={reminder._id}>
                  <strong>{reminder.medication}</strong>
                  <p className={styles.reminderWhen}>
                    <Chip tone={reminder.due ? "warn" : "info"}>{t(reminder.due ? "Due today" : "Next reminder")}</Chip>
                    {dateTime(reminder.scheduledAt)}
                  </p>
                  <Link href={`/documents/${reminder.sourceId}`}>{t("Source prescription")}</Link>
                </li>)}
              </ul> : <p>{t("No active reminders.")}</p>}
            </div>
            <div className={`card ${styles.tile}`}>
              {questions.length ? <details>
                <summary><span>{t("Questions for your care team")}</span><span className="badge-count">{questions.length}</span></summary>
                <ul className={styles.activityList} role="list">
                  {questions.map(({ id, text, createdAt, acknowledgedAt, sources }) => <li key={id}>
                    <Chip tone={acknowledgedAt ? "success" : "info"}>{t(acknowledgedAt ? "Acknowledged by the care team" : "Sent")}</Chip>
                    <p>{dateTime(acknowledgedAt ?? createdAt)}</p>
                    {acknowledgedAt && <p>{t("Sent")} · {dateTime(createdAt)}</p>}
                    <p className="review-text">{text}</p>
                    {sources.map((source) => <p key={source.id}>
                      <Link href={`/documents/${source.id}`}>{source.title}</Link> · {date(source.date)}
                    </p>)}
                  </li>)}
                </ul>
              </details> : <>
                <h3>{t("Questions for your care team")}</h3>
                <p>{t("No questions sent.")}</p>
              </>}
            </div>
            <div className={`card ${styles.tile}`}>
              {receipts.length ? <details>
                <summary><span>{t("Check-in receipts")}</span><span className="badge-count">{receipts.length}</span></summary>
                <ul className={styles.activityList} role="list">
                  {receipts.map(({ _id, encounterId, submittedAt }) => {
                    const receiptVisit = encounters.find(({ _id }) => _id === encounterId);
                    return receiptVisit && <li key={_id}>
                      <strong>{receiptVisit.reason}</strong>
                      <p>{date(receiptVisit.date)}</p>
                      <p>{actor.name} · {dateTime(submittedAt)}</p>
                    </li>;
                  })}
                </ul>
              </details> : <>
                <h3>{t("Check-in receipts")}</h3>
                <p>{t("No check-ins sent.")}</p>
              </>}
            </div>
          </div>
        </section>

        <section className="card" aria-labelledby="portal-records">
          <div className="section-title"><h2 id="portal-records">{t("Recent records")}</h2></div>
          {documents.length ? <ul className="record-list" role="list">
            {documents.map((document) => <li key={document._id}>
              <RecordRow href={`/documents/${document._id}`} title={document.title} meta={<>
                {date(document.date)}
                {document.status === "pending" && <span className="status-pending">{t("Pending")}</span>}
              </>} />
            </li>)}
          </ul> : <p>{t("No records available.")}</p>}
          {visit && <Link className={`action-link secondary ${styles.browse}`} href={voiceHref("personal-records", visit._id)}>
            {t("Browse all records")} <span aria-hidden="true">→</span>
          </Link>}
        </section>
      </div>

      <section className="help-footer" aria-labelledby="portal-help">
        <div>
          <h2 id="portal-help">{t("Help")}</h2>
          <p>{t("Not sure how speaking to WisprBot works? Try a practice conversation first. Nothing is sent to your care team.")}</p>
        </div>
        <Link className="action-link ghost" href="/voice">{t("Open voice practice")}</Link>
      </section>
    </div>
  );
}
