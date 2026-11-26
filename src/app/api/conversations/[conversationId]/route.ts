import { patientAppointments } from "../../../../lib/care/appointments";
import { privateJson } from "../../../../lib/http";
import { conversationHistory } from "../../../../lib/voice/conversations";
import { getConversation, voiceRoute, type ConversationParams } from "../../../../lib/voice/route";

export function GET(request: Request, { params }: ConversationParams) {
  return voiceRoute(request, async (actor) => {
    const conversation = await getConversation(actor, (await params).conversationId);
    const exchanges = await conversationHistory(conversation);
    const appointments = conversation.surface === "follow-up" && conversation.patientId
      ? await patientAppointments(conversation.patientId) : undefined;
    return privateJson({ appointments, locale: conversation.locale, exchanges, pendingDecision: exchanges.at(-1)?.reply.pendingDecision });
  });
}
