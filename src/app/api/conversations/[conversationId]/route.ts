import { visitRecapForPatient } from "../../../../lib/care/recaps";
import { patientAppointments } from "../../../../lib/care/appointments";
import { privateJson } from "../../../../lib/http";
import { readConversation } from "../../../../lib/voice/conversations";
import { getConversation, voiceRoute, type ConversationParams } from "../../../../lib/voice/route";

export function GET(request: Request, { params }: ConversationParams) {
  return voiceRoute(request, async (actor) => {
    const conversation = await getConversation(actor, (await params).conversationId);
    const { exchanges, archived } = await readConversation(conversation);
    const appointments = conversation.surface === "follow-up" && conversation.patientId
      ? await patientAppointments(conversation.patientId) : undefined;
    const visitRecap = conversation.surface === "follow-up" && actor.role === "patient" && conversation.patientId && conversation.encounterId
      ? await visitRecapForPatient({ actorRole: actor.role, actorId: actor._id, patientId: conversation.patientId, encounterId: conversation.encounterId })
      : undefined;
    return privateJson({ appointments, visitRecap, locale: conversation.locale, exchanges,
      ...(archived ? { readOnly: true } : { pendingDecision: exchanges.at(-1)?.reply.pendingDecision }) });
  });
}
