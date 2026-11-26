import { privateJson } from "../../../../lib/http";
import { currentActor } from "../../../../lib/session";
import { getWorkspace } from "../../../../lib/workspace";

export async function GET(request: Request, { params }: { params: Promise<{ view: string }> }) {
  const actor = await currentActor();
  if (!actor) return privateJson({ error: "Sign in to continue." }, 401);
  const { view } = await params;
  if (view !== actor.role) return privateJson({ error: "Workspace unavailable." }, 404);
  const query = new URL(request.url).searchParams;
  const workspace = await getWorkspace(actor, query.get("patientId") || undefined, query.get("encounterId") || undefined);
  return workspace ? privateJson(workspace) : privateJson({ error: "Workspace unavailable." }, 404);
}
