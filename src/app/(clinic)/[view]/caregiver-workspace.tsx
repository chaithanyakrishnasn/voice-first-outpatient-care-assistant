import Link from "next/link";
import type { Actor } from "../../../lib/data";
import { formatDate, formatDateTime } from "../../../lib/format";
import { intakeReceipts } from "../../../lib/intake/service";
import type { getWorkspace } from "../../../lib/workspace";
import { getUi } from "../../ui-server";
import { Chip, ContextBar, EmptyState, PageHeader, RecordRow, initials } from "../_components/ui";

type Workspace = NonNullable<Awaited<ReturnType<typeof getWorkspace>>>;

const scopeLabels = { intake: "Check-in", booking: "Booking", records: "Records" } as const;

export default async function CaregiverWorkspace({ actor, workspace }: { actor: Actor; workspace: Workspace }) {
  const { t, locale } = await getUi();
  const { patients, selectedPatient, selectedEncounter, encounters, documents, patientScopes } = workspace;
  const receipts = selectedPatient && patientScopes.includes("intake")
    ? await intakeReceipts(actor, selectedPatient._id, encounters.map(({ _id }) => _id)) : [];
  const featured = selectedEncounter ?? encounters[0];
  const others = encounters.filter(({ _id }) => _id !== featured?._id);
  const voiceHref = (surface: "intake" | "follow-up" | "personal-records", encounter: (typeof encounters)[number]) => ({
    pathname: "/voice", query: { surface, patientId: encounter.patientId, encounterId: encounter._id },
  });

  return <>
    <PageHeader eyebrow={t("Caregiver")} title={t("Caregiver workspace")}
      lede={selectedPatient ? t("Help the people you support check in, follow up, and find their records. Everything you send is attributed to you.")
        : t("Choose a patient to get started.")} />
    <div className="split split--start">
      <section className="card" aria-labelledby="supported-patients">
        <h2 id="supported-patients">{t("Patients you support")}</h2>
        {patients.length === 0 ? <EmptyState>{t("No active caregiver grants.")}</EmptyState>
          : <ul className="person-list">
            {patients.map((patient) => <li key={patient._id}>
              <Link className="person-card" href={{ pathname: "/caregiver", query: { patientId: patient._id } }}
                aria-current={selectedPatient?._id === patient._id ? "page" : undefined}>
                <span className="avatar avatar--soft" aria-hidden="true">{initials(patient.name)}</span>
                {patient.name}
              </Link>
            </li>)}
          </ul>}
      </section>

      <div className="stack">
        {selectedPatient && <ContextBar name={selectedPatient.name} meta={t("You are acting for this patient. Your access covers:")}
          chips={patientScopes.length ? patientScopes.map((scope) => <Chip key={scope} tone="accent">{t(scopeLabels[scope])}</Chip>)
            : <Chip tone="warn">{t("No active access")}</Chip>} />}

        {selectedPatient && <section className="card" aria-labelledby="caregiver-visit">
          <p className="eyebrow">{t(selectedEncounter ? "Selected visit" : "Most recent visit")}</p>
          {featured ? <>
            <h2 id="caregiver-visit">{featured.reason}</h2>
            <p className="meta">
              <time dateTime={featured.date.toISOString()}>{formatDate(featured.date, locale)}</time>
              {receipts.some(({ encounterId }) => encounterId === featured._id) && <Chip tone="success">{t("Check-in sent")}</Chip>}
            </p>
            <div className="visit-actions">
              {patientScopes.includes("intake") && <Link className="action-link" href={voiceHref("intake", featured)}>
                {locale === "en-IN" ? `Check in for ${featured.reason.toLowerCase()}` : t("Check in")}
              </Link>}
              {patientScopes.includes("booking") && <Link className="action-link secondary" href={voiceHref("follow-up", featured)}>
                {t("Visit recap and appointments")}
              </Link>}
              {patientScopes.includes("records") && <Link className="action-link secondary" href={voiceHref("personal-records", featured)}>
                {t("Records and prescriptions")}
              </Link>}
            </div>
            {others.length > 0 && <details className="visit-others">
              <summary>{t("Other visits")}</summary>
              <ul className="item-list">
                {others.map((visit) => <li key={visit._id}>
                  <Link href={{ pathname: "/caregiver", query: { patientId: visit.patientId, encounterId: visit._id } }}>{visit.reason}</Link>
                  <span>{formatDate(visit.date, locale)}</span>
                </li>)}
              </ul>
            </details>}
          </> : <>
            <h2 id="caregiver-visit" className="visually-hidden">{t("Most recent visit")}</h2>
            <EmptyState>{t("No visits available.")}</EmptyState>
          </>}
        </section>}

        {selectedPatient && <div className="split split--even">
          <section className="card" aria-labelledby="caregiver-records">
            <h2 id="caregiver-records">{locale === "en-IN" ? `Records for ${selectedPatient.name}` : `${t("Records")} · ${selectedPatient.name}`}</h2>
            {!patientScopes.includes("records") ? <EmptyState>{t("Your access does not include records for this patient.")}</EmptyState>
              : documents.length === 0 ? <EmptyState>{t("No records available.")}</EmptyState>
              : <ul className="record-list" role="list">
                {documents.map((document) => <li key={document._id}>
                  <RecordRow href={`/documents/${document._id}`} title={document.title} meta={<>
                    <time dateTime={document.date.toISOString()}>{formatDate(document.date, locale)}</time>
                    {document.status === "pending" && <span className="status-pending">{t("Pending")}</span>}
                  </>} />
                </li>)}
              </ul>}
          </section>
          {patientScopes.includes("intake") && <section className="card" aria-labelledby="caregiver-receipts">
            <h2 id="caregiver-receipts">{t("Check-in receipts")}</h2>
            {!receipts.length ? <EmptyState>{t("No check-ins sent.")}</EmptyState> : <ul className="item-list">
              {receipts.map(({ _id, encounterId, submittedAt }) => {
                const visit = encounters.find(({ _id }) => _id === encounterId);
                return visit && <li key={_id}><strong>{visit.reason} · {formatDate(visit.date, locale)}</strong>
                  <span>{actor.name} · {formatDateTime(submittedAt, locale)} IST</span></li>;
              })}
            </ul>}
          </section>}
        </div>}
      </div>
    </div>
    <section className="help-footer" aria-labelledby="workspace-help">
      <div>
        <h2 id="workspace-help">{t("Help")}</h2>
        <p>{t("Try a practice conversation to see how spoken review and correction work. Nothing is sent to the care team.")}</p>
      </div>
      <Link className="action-link ghost" href="/voice">{t("Open voice practice")}</Link>
    </section>
  </>;
}
