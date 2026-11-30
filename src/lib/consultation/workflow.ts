import type { ConversationReply, ConsultationTurn, Exchange, SourceReference, Turn } from "../voice/contracts";
import type { PracticeDecision } from "../voice/graph";
import { ProviderUnavailable, type interpretTurn } from "../voice/providers";
import { translate } from "../ui-copy";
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
  const t = (text: string) => translate(turn.locale, text);
  let replyText = t("Staff took over this turn.");
  if (decision.decision === "confirm" && current.sourceLocale === current.targetLocale) {
    status = "translated";
    replyText = current.originalText;
  } else if (decision.decision === "confirm") {
    try {
      const { translatedText, intent } = await interpret(current.originalText, current.sourceLocale, current.targetLocale);
      status = intent === "translate" && translatedText ? "translated" : "unclear";
      replyText = status === "translated" ? translatedText! : t("Translation is unclear. Correct the source or continue with staff.");
    } catch (error) {
      if (!(error instanceof ProviderUnavailable)) throw error;
      status = "unclear";
      replyText = t("Translation is unavailable. Correct the source or continue with staff.");
    }
  }
  return {
    requestId: decision.requestId,
    reply: {
      responseId: decision.requestId, consultation: { ...current, status },
      locale: status === "translated" ? current.targetLocale : turn.locale,
      replyText, sourceRefs: [],
    },
  };
}

const messages = {
  "en-IN": { choose: "Several records match. Choose a title or date.", found: "Matching record found.", missing: "No matching record is available. Try a document type, visit, or date.", cancelled: "Record selection cancelled." },
  "hi-IN": { choose: "एक से अधिक रिकॉर्ड मिले। शीर्षक या तारीख़ चुनें।", found: "मेल खाने वाला रिकॉर्ड मिला।", missing: "कोई रिकॉर्ड नहीं मिला। दस्तावेज़ का प्रकार, मुलाक़ात या तारीख़ बताएँ।", cancelled: "रिकॉर्ड का चुनाव रद्द हो गया।" },
  "kn-IN": { choose: "ಒಂದಕ್ಕಿಂತ ಹೆಚ್ಚು ದಾಖಲೆಗಳು ದೊರಕಿವೆ. ಶೀರ್ಷಿಕೆ ಅಥವಾ ದಿನಾಂಕ ಆಯ್ಕೆಮಾಡಿ.", found: "ಹೊಂದುವ ದಾಖಲೆ ದೊರಕಿದೆ.", missing: "ಹೊಂದುವ ದಾಖಲೆ ಇಲ್ಲ. ದಾಖಲೆಯ ಪ್ರಕಾರ, ಭೇಟಿ ಅಥವಾ ದಿನಾಂಕ ತಿಳಿಸಿ.", cancelled: "ದಾಖಲೆಯ ಆಯ್ಕೆ ರದ್ದಾಗಿದೆ." },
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
