import type { z } from "zod";
import type { Actor } from "../data";
import { privateJson, sameOrigin } from "../http";
import { currentActor } from "../session";
import { idSchema } from "./contracts";
import { ConversationError, requireConversation } from "./conversations";
import { ProviderUnavailable } from "./providers";

export async function voiceRoute(request: Request, action: (actor: Actor) => Promise<Response>) {
  if (request.method !== "GET" && !sameOrigin(request)) {
    return privateJson({ error: "Request origin is invalid." }, 403);
  }
  try {
    const actor = await currentActor();
    return actor ? await action(actor) : privateJson({ error: "Sign in to continue." }, 401);
  } catch (error) {
    if (error instanceof ConversationError) return privateJson({ error: error.message }, error.status);
    if (error instanceof ProviderUnavailable) {
      return privateJson({ error: "The speech or language service is unavailable. Try again or use the text options." }, 503);
    }
    console.error("WisprBot voice route failed.");
    return privateJson({ error: "The voice workspace is temporarily unavailable. Try again." }, 503);
  }
}

export async function parseJson<T>(request: Request, schema: z.ZodType<T>): Promise<T> {
  const result = schema.safeParse(await request.json().catch(() => null));
  if (!result.success) throw new ConversationError(400, "Check the submitted fields.");
  return result.data;
}

export type ConversationParams = { params: Promise<{ conversationId: string }> };

export async function getConversation(actor: Actor, id: unknown) {
  const parsed = idSchema.safeParse(id);
  if (!parsed.success) throw new ConversationError(404, "Conversation unavailable.");
  return requireConversation(actor, parsed.data);
}
