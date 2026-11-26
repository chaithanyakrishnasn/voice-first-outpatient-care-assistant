import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { formatDate } from "../../../../lib/format";
import { currentActor } from "../../../../lib/session";
import { readDocument } from "../../../../lib/workspace";

export default async function DocumentPage({ params }: { params: Promise<{ documentId: string }> }) {
  const actor = await currentActor();
  if (!actor) redirect("/login");
  const { documentId } = await params;
  const document = await readDocument(actor, documentId);
  if (!document) notFound();

  return (
    <article className="card document">
      <Link href={{ pathname: `/${actor.role}`, query: { patientId: document.patientId, encounterId: document.encounterId } }}>Back to visit</Link>
      <h1>{document.title}</h1>
      <p>{formatDate(document.date)}</p>
      {document.status === "pending"
        ? <p>This report is pending.</p>
        : document.sections.map((section, index) => <section key={index}><h2>{section.label}</h2><p>{section.text}</p></section>)}
    </article>
  );
}
