import { privateJson } from "../../../lib/http";
import { conversationSchema } from "../../../lib/voice/contracts";
import { createConversation } from "../../../lib/voice/conversations";
import { parseJson, voiceRoute } from "../../../lib/voice/route";

export function POST(request: Request) {
  return voiceRoute(request, async (actor) => {
    const { patientId, encounterId, locale, surface } = await parseJson(request, conversationSchema);
    const conversationId = await createConversation(actor, { patientId, encounterId, locale, surface });
    return privateJson({ conversationId }, 201);
  });
}
