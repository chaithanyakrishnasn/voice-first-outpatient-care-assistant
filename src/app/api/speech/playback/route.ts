import { translatedSentences } from "../../../../lib/consultation/sentences";
import { recapText } from "../../../../lib/care/recap-text";
import { z } from "zod";
import { privateHeaders } from "../../../../lib/http";
import { idSchema } from "../../../../lib/voice/contracts";
import { ConversationError, readConversation } from "../../../../lib/voice/conversations";
import { synthesizeSpeech } from "../../../../lib/voice/providers";
import { getConversation, parseJson, voiceRoute } from "../../../../lib/voice/route";

const schema = z.object({ conversationId: idSchema, responseId: idSchema, sentence: z.number().int().nonnegative().optional(), recapPart: z.enum(["full", "follow-up", "contact"]).optional() });

export function POST(request: Request) {
  return voiceRoute(request, async (actor) => {
    const { conversationId, responseId, sentence, recapPart } = await parseJson(request, schema);
    const conversation = await getConversation(actor, conversationId);
    const { exchanges } = await readConversation(conversation);
    const exchange = exchanges.find(({ reply }) => reply.responseId === responseId);
    if (!exchange) throw new ConversationError(404, "Playback unavailable.");
    const { reply } = exchange;
    const translated = reply.consultation?.status === "translated";
    if (sentence !== undefined && !translated) throw new ConversationError(404, "Sentence unavailable.");
    if (recapPart && !reply.recap) throw new ConversationError(404, "Recap unavailable.");
    const recap = recapPart && reply.recap;
    const locale = recap ? recap.locale : reply.locale;
    const text = recap && recapPart ? recapText(recap, recapPart)
      : sentence === undefined ? reply.replyText : translatedSentences(reply.replyText, locale)[sentence];
    if (!text) throw new ConversationError(404, "Sentence unavailable.");
    const audio = await synthesizeSpeech(text, locale);
    return new Response(Uint8Array.from(audio), { headers: { ...privateHeaders, "Content-Type": "audio/mpeg" } });
  });
}
