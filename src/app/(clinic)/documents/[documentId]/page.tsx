import { getUi } from "../../../ui-server";
import { notFound, redirect } from "next/navigation";
import { formatDate } from "../../../../lib/format";
import { currentActor } from "../../../../lib/session";
import { getWorkspace, readDocument } from "../../../../lib/workspace";
import { BackLink, Chip } from "../../_components/ui";

const documentTypes: Record<string, string> = { report: "Report", prescription: "Prescription", allergy: "Allergy", "visit-note": "Visit note" };

export default async function DocumentPage({ params, searchParams }: { params: Promise<{ documentId: string }>; searchParams: Promise<{ fromEncounter?: string }> }) {
  const { t, locale: uiLocale } = await getUi();
  const actor = await currentActor();
  if (!actor) redirect("/login");
  const { documentId } = await params;
  const document = await readDocument(actor, documentId);
  if (!document) notFound();

  const { fromEncounter } = await searchParams;
  const origin = typeof fromEncounter === "string" ? await getWorkspace(actor, document.patientId, fromEncounter) : null;
  const pending = document.status === "pending";
  return (
    <article className="document">
      <BackLink href={{ pathname: `/${actor.role}`, query: { patientId: document.patientId, encounterId: origin?.selectedEncounter?._id ?? document.encounterId } }}>{t("Back to visit")}</BackLink>
      <div className="card">
        <header className="document-header">
          <p className="eyebrow">{t(documentTypes[document.type] ?? "Records")}</p>
          <h1>{document.title}</h1>
          <p className="meta">
            <time dateTime={document.date.toISOString()}>{formatDate(document.date, uiLocale)}</time>
            {pending ? <Chip tone="warn">{t("Pending")}</Chip> : <Chip tone="success">{t("Available")}</Chip>}
          </p>
        </header>
        {pending
          ? <p className="callout callout--warn">{t("This report is pending.")}</p>
          : <div className="document-body">
            {document.sections.map((section, index) => <section key={index}><h2>{section.label}</h2><p lang={document.locale}>{section.text}</p></section>)}
          </div>}
      </div>
    </article>
  );
}
