import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { clinicianRecap } from "../../../../lib/care/recaps";
import { formatDate } from "../../../../lib/format";
import { currentActor } from "../../../../lib/session";
import RecapEditor from "./recap-editor";

export default async function RecapPage({ params }: { params: Promise<{ encounterId: string }> }) {
  const actor = await currentActor();
  if (!actor) redirect("/login");
  const { encounterId } = await params;
  const context = await clinicianRecap(actor, encounterId);
  if (!context) notFound();
  const { encounter, patient, draft } = context;
  return <>
    <Link href={`/handoff/${encounter._id}`}>Back to clinician briefing</Link>
    <h1>Visit recap</h1>
    <p>{patient.name} · {encounter.reason} · {formatDate(encounter.date)}</p>
    <RecapEditor encounterId={encounter._id} patientLocale={patient.locale} initial={draft ?? undefined} />
  </>;
}
