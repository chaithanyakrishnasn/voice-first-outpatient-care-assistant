import { z } from "zod";
import { privateJson } from "../../../../lib/http";
import { acknowledgeQuestion } from "../../../../lib/records/service";
import { idSchema } from "../../../../lib/voice/contracts";
import { parseJson, voiceRoute } from "../../../../lib/voice/route";

const acknowledgementSchema = z.object({
  questionId: z.string().refine((value) => {
    const parts = value.split("/");
    return parts.length === 2 && parts.every((part) => idSchema.safeParse(part).success);
  }),
});

export function POST(request: Request, { params }: { params: Promise<{ encounterId: string }> }) {
  return voiceRoute(request, async (actor) => {
    const { encounterId } = await params;
    if (!z.string().min(1).max(100).safeParse(encounterId).success) return privateJson({ error: "Question unavailable." }, 404);
    const { questionId } = await parseJson(request, acknowledgementSchema);
    const acknowledgement = await acknowledgeQuestion(actor, encounterId, questionId);
    return acknowledgement ? privateJson({ acknowledgedAt: acknowledgement.date })
      : privateJson({ error: "Question unavailable." }, 404);
  });
}
