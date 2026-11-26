import type { ConversationReply, ConsultationTurn, Exchange, SourceReference, Turn } from "../voice/contracts";
import type { PracticeDecision } from "../voice/graph";
import { ProviderUnavailable, type interpretTurn } from "../voice/providers";
import { scopedRecords, searchRecords, sourceReference, type RecordScope } from "./search";

export type StaffTurn = Turn & {
  generatedText?: string;
  consultation?: Pick<ConsultationTurn, "speaker" | "turnId" | "revision" | "sourceLocale" | "targetLocale">;
  recordScope?: RecordScope;
};

export function consultationReview(turn: StaffTurn, decisionId: string, revision: number): Exchange {
  const text = turn.reviewedText;
  return {
    requestId: turn.requestId, reviewedText: text, generatedText: turn.generatedText,
    reply: {
      responseId: turn.requestId, replyText: text, locale: turn.locale, sourceRefs: [],
      consultation: { ...turn.consultation!, revision, originalText: text, status: "review" },
      pendingDecision: { decisionId, revision, readbackText: text, kind: "review" },
    },
  };
}

export async function decideConsultation(turn: StaffTurn, latest: Exchange, decision: PracticeDecision, interpret: typeof interpretTurn): Promise<Exchange> {
  const current = latest.reply.consultation!;
  const pending = latest.reply.pendingDecision!;
  if (decision.decision === "edit") {
    return consultationReview({
      ...turn, requestId: decision.requestId, reviewedText: decision.reviewedText,
      generatedText: decision.generatedText ?? latest.generatedText,
    }, pending.decisionId, pending.revision + 1);
  }
  let status: ConsultationTurn["status"] = "cancelled";
  let replyText = "Staff took over this turn.";
  if (decision.decision === "confirm" && current.sourceLocale === current.targetLocale) {
    status = "translated";
    replyText = current.originalText;
  } else if (decision.decision === "confirm") {
    try {
      const { translatedText, intent } = await interpret(current.originalText, current.sourceLocale, current.targetLocale);
      status = intent === "translate" && translatedText ? "translated" : "unclear";
      replyText = status === "translated" ? translatedText! : "Translation is unclear. Correct the source or continue with staff.";
    } catch (error) {
      if (!(error instanceof ProviderUnavailable)) throw error;
      status = "unclear";
      replyText = "Translation is unavailable. Correct the source or continue with staff.";
    }
  }
  return {
    requestId: decision.requestId,
    reply: {
      responseId: decision.requestId, consultation: { ...current, status },
      locale: status === "translated" ? current.targetLocale : "en-IN",
      replyText, sourceRefs: [],
    },
  };
}

const messages = {
  "en-IN": { choose: "Several records match. Choose a title or date.", found: "Matching record found.", missing: "No matching record is available. Try a document type, visit, or date.", cancelled: "Record selection cancelled." },
  "te-IN": { choose: "ఒకటి కంటే ఎక్కువ రికార్డులు ఉన్నాయి. శీర్షిక లేదా తేదీని ఎంచుకోండి.", found: "సరిపోలిన రికార్డు దొరికింది.", missing: "సరిపోలిన రికార్డు లేదు. పత్రం రకం, సందర్శన లేదా తేదీని చెప్పండి.", cancelled: "రికార్డు ఎంపిక రద్దు చేయబడింది." },
  "ml-IN": { choose: "ഒന്നിലധികം രേഖകൾ ലഭ്യമാണ്. പേരോ തീയതിയോ തിരഞ്ഞെടുക്കുക.", found: "പൊരുത്തപ്പെടുന്ന രേഖ കണ്ടെത്തി.", missing: "പൊരുത്തപ്പെടുന്ന രേഖ ലഭ്യമല്ല. രേഖയുടെ തരമോ സന്ദർശനമോ തീയതിയോ പറയുക.", cancelled: "രേഖ തിരഞ്ഞെടുക്കൽ റദ്ദാക്കി." },
};

export async function recordExchange(turn: StaffTurn, exchanges: Exchange[], decision?: PracticeDecision): Promise<Exchange> {
  const latest = exchanges.at(-1)?.reply;
  const requestId = decision?.requestId ?? turn.requestId;
  const fromEdit = decision?.decision === "edit";
  const text = fromEdit ? decision.reviewedText : turn.reviewedText;
  const labels = messages[turn.locale];
  const reply: ConversationReply = { responseId: requestId, locale: turn.locale, replyText: labels.missing, sourceRefs: [] };
  if (decision?.decision === "cancel") {
    reply.replyText = labels.cancelled;
    return { requestId, reply };
  }
  const records = await scopedRecords(turn.recordScope!);
  const previous = exchanges.findLast(({ reply }) => reply.openedSourceId)?.reply.openedSourceId;
  let refs: SourceReference[] = [];
  if (records) {
    refs = (decision?.decision === "select"
      ? records.documents.filter(({ _id }) => _id === decision.sourceId && latest?.sourceRefs.some(({ id }) => id === _id))
      : searchRecords(text, records, previous)).map(sourceReference);
  }
  reply.sourceRefs = refs;
  if (refs.length === 1) {
    reply.replyText = labels.found;
    reply.openedSourceId = refs[0].id;
  } else if (refs.length > 1) {
    reply.replyText = labels.choose;
    reply.pendingDecision = {
      decisionId: latest?.pendingDecision?.decisionId ?? requestId,
      revision: (latest?.pendingDecision?.revision ?? 0) + 1, readbackText: text, kind: "record-choice",
    };
  }
  return {
    requestId, reply,
    reviewedText: decision?.decision === "select" ? decision.spokenText : text,
    generatedText: decision ? decision.generatedText : turn.generatedText,
  };
}
