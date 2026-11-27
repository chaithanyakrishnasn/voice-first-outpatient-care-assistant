import { getUi } from "../../../ui-server";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { formatDate, formatDateTime } from "../../../../lib/format";
import { intakeSections } from "../../../../lib/intake/draft";
import { encounterIntakes, intakeBriefing } from "../../../../lib/intake/service";
import { careTeamInbox } from "../../../../lib/records/service";
import { currentActor } from "../../../../lib/session";
import { BackLink, Chip, ContextBar, EmptyState, PageHeader } from "../../_components/ui";
import Acknowledge from "./acknowledge";
import ClinicalReview from "./review";

const documentTypes: Record<string, string> = { report: "Report", prescription: "Prescription", allergy: "Allergy", "visit-note": "Visit note" };

export default async function HandoffPage({ params }: { params: Promise<{ encounterId: string }> }) {
  const { t, locale: uiLocale } = await getUi();
  const actor = await currentActor();
  if (!actor) redirect("/login");
  const { encounterId } = await params;
  const handoff = await encounterIntakes(actor, encounterId);
  if (!handoff) notFound();
  const { encounter, patient, intakes } = handoff;
  const inbox = await careTeamInbox(actor, encounterId);
  const briefing = actor.role === "clinician" ? await intakeBriefing(actor, encounterId) : null;
  const unacknowledged = inbox?.filter(({ acknowledgedAt }) => !acknowledgedAt).length ?? 0;

  return <>
    <BackLink href={{ pathname: `/${actor.role}`, query: { encounterId } }}>{t("Back to encounter")}</BackLink>
    <PageHeader eyebrow={actor.role === "nurse" ? t("Nurse") : t("Clinician")}
      title={actor.role === "nurse" ? t("Nurse handoff") : t("Clinician briefing")}
      lede={actor.role === "nurse"
        ? t("Confirmed check-in details with the original-language wording, and questions from the patient for this visit.")
        : t("Review what was reported, check the cited records, and approve the clinical note.")}
      actions={briefing && <Link className="action-link secondary" href={`/recap/${encounter._id}`}>{t("Prepare visit recap")}</Link>} />
    <ContextBar name={patient?.name ?? encounter.reason} meta={<>{patient && `${encounter.reason} · `}{formatDate(encounter.date, uiLocale)}</>}
      chips={intakes.length ? <Chip tone="success">{t("Confirmed intake available")}</Chip> : <Chip>{t("Waiting for intake")}</Chip>} />

    <div className="split">
      <section className="stack" aria-labelledby="intake-heading">
        <div className="section-title">
          <h2 id="intake-heading">{t("Confirmed patient intake")}</h2>
        </div>
        {intakes.length === 0 && <EmptyState>{t("Waiting for a patient-confirmed intake.")}</EmptyState>}
        {intakes.map((intake) => {
          const caregiver = intake.reporter?.role === "caregiver";
          return <article key={intake._id} className="intake-article">
            <header>
              <p className="attribution">
                <strong>{intake.reporter
                  ? `${t("Reported by {name}").replace("{name}", () => intake.reporter!.name)} · ${caregiver ? t("Caregiver") : t("Patient")}`
                  : t("Patient report")}</strong>
              </p>
              <p className="meta">
                <span>{t("Submitted")} <time dateTime={intake.submittedAt.toISOString()}>{formatDateTime(intake.submittedAt, uiLocale)} IST</time></span>
                <Chip tone="accent" plain>{t("Patient readback revision")} {intake.revision}</Chip>
              </p>
            </header>
            <div className="split split--even">
              <section className="card">
                <h3>{caregiver ? t("Caregiver observations") : t("Patient-reported details")}</h3>
                <dl className="definition-grid">
                  {intakeSections(intake.draft, uiLocale).map(({ label, text }, index) =>
                    <div key={index}><dt><strong>{label}</strong></dt><dd lang={intake.locale}>{text}</dd></div>)}
                </dl>
              </section>
              <section className="card">
                <h3>{t("Original-language transcript")}</h3>
                <ol className="transcript-list">
                  {intake.transcript.map(({ reviewedText, generatedText }, index) => <li key={index} lang={intake.locale}>
                    <p>{reviewedText}</p>
                    {generatedText && <details><summary>{t("Generated wording")}</summary><p>{generatedText}</p></details>}
                  </li>)}
                </ol>
              </section>
            </div>
            {actor.role === "clinician" && <ClinicalReview id={intake._id} draft={intake.clinicalDraft} note={intake.clinicalNote} />}
          </article>;
        })}
      </section>

      <aside className="stack sticky-aside">
        {briefing && <section className="card" aria-labelledby="prior-records-heading">
          <h2 id="prior-records-heading">{t("Prior records")}</h2>
          {briefing.lastVisit && <p className="meta">
            <Link href={{ pathname: "/clinician", query: { encounterId: briefing.lastVisit._id } }}>{t("Last visit")}</Link>
            <time dateTime={briefing.lastVisit.date.toISOString()}>{formatDate(briefing.lastVisit.date, uiLocale)}</time>
          </p>}
          {briefing.sources.length ? <ul className="item-list">
            {briefing.sources.map((source) => <li key={source._id}>
              <Link href={{ pathname: `/documents/${source._id}`, query: { fromEncounter: encounterId } }}>{source.title}</Link>
              <span className="meta">
                <span>{t(documentTypes[source.type] ?? source.type)}</span>
                <time dateTime={source.date.toISOString()}>{formatDate(source.date, uiLocale)}</time>
              </span>
            </li>)}
          </ul> : <EmptyState>{t("No available records linked to this briefing.")}</EmptyState>}
        </section>}
        <section className="card" aria-labelledby="inbox-heading">
          <div className="section-title">
            <h2 id="inbox-heading">{t("Care-team inbox")}</h2>
            {unacknowledged > 0 && <span className="badge-count" aria-label={`${unacknowledged} ${t("awaiting acknowledgement")}`}>{unacknowledged}</span>}
          </div>
          {!inbox?.length && <EmptyState>{t("No questions for this visit.")}</EmptyState>}
          <ul className="item-list">
            {inbox?.map((question) => <li key={question.id} className="inbox-item">
              <p className="review-text">{question.text}</p>
              <span><time dateTime={question.createdAt.toISOString()}>{formatDateTime(question.createdAt, uiLocale)}</time></span>
              {question.sources.map((source) => <span key={source.id}>
                <Link href={`/documents/${source.id}`}>{source.title}</Link> · {formatDate(source.date, uiLocale)}
              </span>)}
              {question.acknowledgedAt
                ? <span><Chip tone="success">{t("Acknowledged by the care team")}</Chip> {formatDateTime(question.acknowledgedAt, uiLocale)}</span>
                : <Acknowledge encounterId={encounterId} questionId={question.id} />}
            </li>)}
          </ul>
        </section>
      </aside>
    </div>
  </>;
}
