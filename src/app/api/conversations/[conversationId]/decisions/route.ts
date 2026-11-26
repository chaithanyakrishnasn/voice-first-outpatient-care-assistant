import { privateJson } from "../../../../../lib/http";
import { decisionSchema } from "../../../../../lib/voice/contracts";
import { advanceConversation } from "../../../../../lib/voice/conversations";
import { getConversation, parseJson, voiceRoute, type ConversationParams } from "../../../../../lib/voice/route";

export function POST(request: Request, { params }: ConversationParams) {
  return voiceRoute(request, async (actor) => {
    const conversation = await getConversation(actor, (await params).conversationId);
    const decision = await parseJson(request, decisionSchema);
    return privateJson(await advanceConversation(conversation, decision));
  });
}
