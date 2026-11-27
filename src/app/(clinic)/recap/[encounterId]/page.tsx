import { getUi } from "../../../ui-server";
import { notFound, redirect } from "next/navigation";
import { clinicianRecap } from "../../../../lib/care/recaps";
import { formatDate } from "../../../../lib/format";
import { currentActor } from "../../../../lib/session";
import { BackLink, ContextBar, PageHeader } from "../../_components/ui";
import RecapEditor from "./recap-editor";

export default async function RecapPage({ params }: { params: Promise<{ encounterId: string }> }) {
  const { t, locale: uiLocale } = await getUi();
  const actor = await currentActor();
  if (!actor) redirect("/login");
  const { encounterId } = await params;
  const context = await clinicianRecap(actor, encounterId);
  if (!context) notFound();
  const { encounter, patient, draft } = context;
  return <>
    <BackLink href={`/handoff/${encounter._id}`}>{t("Back to clinician briefing")}</BackLink>
    <PageHeader eyebrow={t("Clinician")} title={t("Visit recap")}
      lede={t("Enter the instructions you approved for this visit. The patient sees only the revision you approve and share.")} />
    <ContextBar name={patient.name} meta={<>{encounter.reason} · {formatDate(encounter.date, uiLocale)}</>} />
    <RecapEditor encounterId={encounter._id} patientLocale={patient.locale} initial={draft ?? undefined} />
  </>;
}
