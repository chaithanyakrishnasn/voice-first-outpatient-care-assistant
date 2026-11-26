import { z } from "zod";
import { privateJson } from "../../../../../lib/http";
import { reviewClinicalDraft } from "../../../../../lib/intake/service";
import { idSchema } from "../../../../../lib/voice/contracts";
import { parseJson, voiceRoute } from "../../../../../lib/voice/route";

const fields = { requestId: idSchema, revision: z.number().int().positive() };
const schema = z.discriminatedUnion("action", [
  z.object({ ...fields, action: z.literal("save"), text: z.string().trim().min(1).max(16_000) }),
  z.object({ ...fields, action: z.literal("approve") }),
]);

export function POST(request: Request, { params }: { params: Promise<{ intakeId: string }> }) {
  return voiceRoute(request, async (actor) => {
    const { intakeId } = await params;
    if (!idSchema.safeParse(intakeId).success) return privateJson({ error: "Intake unavailable." }, 404);
    const action = await parseJson(request, schema);
    const result = await reviewClinicalDraft(actor, intakeId, action);
    if (result.status === 404) return privateJson({ error: "Intake unavailable." }, 404);
    if (result.status === 409) return privateJson({ error: "This draft changed. Reload and review the current version." }, 409);
    const { clinicalDraft, clinicalNote } = result.intake;
    return privateJson({ clinicalDraft, clinicalNote });
  });
}
