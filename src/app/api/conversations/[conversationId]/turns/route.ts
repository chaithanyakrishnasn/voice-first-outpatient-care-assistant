import { privateJson } from "../../../../../lib/http";
import { turnSchema } from "../../../../../lib/voice/contracts";
import { advanceConversation } from "../../../../../lib/voice/conversations";
import { getConversation, parseJson, voiceRoute, type ConversationParams } from "../../../../../lib/voice/route";

export function POST(request: Request, { params }: ConversationParams) {
  return voiceRoute(request, async (actor) => {
    const conversation = await getConversation(actor, (await params).conversationId);
    const turn = await parseJson(request, turnSchema);
    return privateJson(await advanceConversation(conversation, turn));
  });
}
