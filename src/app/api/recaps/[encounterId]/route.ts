import { z } from "zod";
import { updateRecap } from "../../../../lib/care/recaps";
import { privateJson } from "../../../../lib/http";
import { idSchema } from "../../../../lib/voice/contracts";
import { parseJson, voiceRoute } from "../../../../lib/voice/route";

const fields = { requestId: idSchema, revision: z.number().int().nonnegative() };
const schema = z.discriminatedUnion("action", [
  z.object({ ...fields, action: z.literal("save"), instructions: z.string().trim().min(1).max(1500),
    summary: z.string().trim().max(1500).optional(), contact: z.string().trim().min(1).max(200),
    followUpDate: z.iso.date().optional() }),
  z.object({ ...fields, action: z.literal("share") }),
]);

export function POST(request: Request, { params }: { params: Promise<{ encounterId: string }> }) {
  return voiceRoute(request, async (actor) => {
    const { encounterId } = await params;
    const input = await parseJson(request, schema);
    const result = await updateRecap(actor, encounterId, input);
    if (result.status === 404) return privateJson({ error: "Visit unavailable." }, 404);
    if (result.status === 409) return privateJson({ error: "The recap changed. Reload and review the current revision." }, 409);
    if (result.status === 400) return privateJson({ error: "Save a patient-language recap before sharing." }, 400);
    return privateJson(result.draft);
  });
}
