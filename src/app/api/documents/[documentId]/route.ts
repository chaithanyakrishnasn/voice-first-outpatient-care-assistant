import { privateJson } from "../../../../lib/http";
import { currentActor } from "../../../../lib/session";
import { readDocument } from "../../../../lib/workspace";

export async function GET(_request: Request, { params }: { params: Promise<{ documentId: string }> }) {
  const actor = await currentActor();
  if (!actor) return privateJson({ error: "Sign in to continue." }, 401);
  const { documentId } = await params;
  const document = await readDocument(actor, documentId);
  return document ? privateJson(document) : privateJson({ error: "Document unavailable." }, 404);
}
