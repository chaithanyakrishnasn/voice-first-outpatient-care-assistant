import { randomUUID } from "node:crypto";
import { collection } from "../../../../lib/data";
import { privateJson } from "../../../../lib/http";
import { localeSchema, maxWavBytes } from "../../../../lib/voice/contracts";
import { ConversationError, readConversation, requireWritableConversation } from "../../../../lib/voice/conversations";
import { transcribeAudio } from "../../../../lib/voice/providers";
import { getConversation, voiceRoute } from "../../../../lib/voice/route";
import { isVoiceWav } from "../../../../lib/voice/wav";

export function POST(request: Request) {
  return voiceRoute(request, async (actor) => {
    if (Number(request.headers.get("content-length")) > maxWavBytes + 8192) {
      throw new ConversationError(413, "Record up to 30 seconds per turn.");
    }
    const form = await request.formData().catch(() => null);
    const audio = form?.get("audio");
    const locale = localeSchema.safeParse(form?.get("locale"));
    if (!(audio instanceof File) || audio.size > maxWavBytes || !locale.success) {
      throw new ConversationError(400, "Provide a supported locale and a WAV recording up to 30 seconds.");
    }
    const conversation = await getConversation(actor, form?.get("conversationId"));
    requireWritableConversation((await readConversation(conversation)).archived);
    const bytes = Buffer.from(await audio.arrayBuffer());
    if (!isVoiceWav(bytes)) throw new ConversationError(400, "Use 16 kHz mono PCM WAV audio.");
    const generatedText = await transcribeAudio(bytes, locale.data);
    const transcriptionId = randomUUID();
    await collection("transcriptions").insertOne({
      _id: transcriptionId, conversationId: conversation._id, generatedText,
      expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
    });
    return privateJson({ transcriptionId, generatedText });
  });
}
