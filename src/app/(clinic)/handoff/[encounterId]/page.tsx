import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { formatDate, formatDateTime } from "../../../../lib/format";
import { intakeSections } from "../../../../lib/intake/draft";
import { encounterIntakes, intakeBriefing } from "../../../../lib/intake/service";
import { careTeamInbox } from "../../../../lib/records/service";
import { currentActor } from "../../../../lib/session";
import ClinicalReview from "./review";

export default async function HandoffPage({ params }: { params: Promise<{ encounterId: string }> }) {
  const actor = await currentActor();
  if (!actor) redirect("/login");
  const { encounterId } = await params;
  const handoff = await encounterIntakes(actor, encounterId);
  if (!handoff) notFound();
  const { encounter, patient, intakes } = handoff;
  const inbox = await careTeamInbox(actor, encounterId);
  const briefing = actor.role === "clinician" ? await intakeBriefing(actor, encounterId) : null;

  return <>
    <Link href={{ pathname: `/${actor.role}`, query: { encounterId } }}>Back to encounter</Link>
    <h1>{actor.role === "nurse" ? "Nurse handoff" : "Clinician briefing"}</h1>
    <p>{patient && `${patient.name} · `}{encounter.reason} · {formatDate(encounter.date)}</p>
    {briefing && <p><Link href={`/recap/${encounter._id}`}>Prepare visit recap</Link></p>}
    {briefing && <section className="card" aria-labelledby="prior-records-heading">
      <h2 id="prior-records-heading">Prior records</h2>
      {briefing.lastVisit && <p>
        <Link href={{ pathname: "/clinician", query: { encounterId: briefing.lastVisit._id } }}>Last visit</Link>
        {" · "}{formatDate(briefing.lastVisit.date)}
      </p>}
      {briefing.sources.length ? <ul className="item-list">
        {briefing.sources.map((source) => <li key={source._id}>
          <Link href={`/documents/${source._id}`}>{source.title}</Link>
          <span>{source.type} · {formatDate(source.date)}</span>
        </li>)}
      </ul> : <p>No available records linked to this briefing.</p>}
    </section>}
    <section className="card">
      <h2>Care-team inbox</h2>
      {!inbox?.length && <p>No questions for this visit.</p>}
      <ul className="item-list">
        {inbox?.map((question) => <li key={question.id}>
          <p className="review-text">{question.text}</p>
          <span>{formatDateTime(question.createdAt)}</span>
          {question.sources.map((source) => <span key={source.id}>
            <Link href={`/documents/${source.id}`}>{source.title}</Link> · {formatDate(source.date)}
          </span>)}
        </li>)}
      </ul>
    </section>
    <h2>Confirmed patient intake</h2>
    {intakes.length === 0 && <p>Waiting for a patient-confirmed intake.</p>}
    {intakes.map((intake) => <article key={intake._id}>
      <p>{intake.reporter ? `Reported by ${intake.reporter.name} · ${intake.reporter.role === "caregiver" ? "Caregiver" : "Patient"}` : "Patient report"}</p>
      <p>Submitted {formatDateTime(intake.submittedAt)} · Patient readback revision {intake.revision}</p>
      <div className="workspace-grid">
        <section className="card">
          <h3>{intake.reporter?.role === "caregiver" ? "Caregiver observations" : "Patient-reported details"}</h3>
          <dl className="item-list">
            {intakeSections(intake.draft, "en-IN").map(({ label, text }, index) =>
              <div key={index}><dt><strong>{label}</strong></dt><dd lang={intake.locale}>{text}</dd></div>)}
          </dl>
        </section>
        <section className="card">
          <h3>Original-language transcript</h3>
          <ol className="item-list">
            {intake.transcript.map(({ reviewedText, generatedText }, index) => <li key={index} lang={intake.locale}>
              <p>{reviewedText}</p>
              {generatedText && <details><summary>Generated wording</summary><p>{generatedText}</p></details>}
            </li>)}
          </ol>
        </section>
        {actor.role === "clinician" && <ClinicalReview id={intake._id} draft={intake.clinicalDraft} note={intake.clinicalNote} />}
      </div>
    </article>)}
  </>;
}
