import { Annotation, type BaseCheckpointSaver, Command, END, START, StateGraph, interrupt } from "@langchain/langgraph";
import type { PatientVisitScope } from "../care/access";
import type { Locale } from "../data";
import type { ConversationReply, Decision, Exchange } from "./contracts";
import { intakeCopy, intakeSections, updateIntake } from "../intake/draft";
import { submitIntake } from "../intake/service";
import { consultationReview, decideConsultation, recordExchange, type StaffTurn } from "../consultation/workflow";
import { personalRecordExchange, type PersonalRecordTurn } from "../records/workflow";
import { followUpExchange, type FollowUpTurn } from "../care/workflow";
import { interpretTurn } from "./providers";

export type PracticeTurn = StaffTurn & FollowUpTurn & PersonalRecordTurn & { intakeScope?: PatientVisitScope & { id: string } };
export type PracticeDecision = Decision & { generatedText?: string; spokenText?: string };

const State = Annotation.Root({
  turn: Annotation<PracticeTurn>,
  exchanges: Annotation<Exchange[]>({ reducer: (old, next) => [...old, ...next], default: () => [] }),
});

const copy = {
  "en-IN": {
    clarification: "Please add more detail or cancel this practice turn.",
    edit: "Add detail or edit", cancel: "Cancel",
    confirmed: "Practice review confirmed.",
    cancelled: "Practice review cancelled.",
  },
  "te-IN": {
    clarification: "దయచేసి మరిన్ని వివరాలు ఇవ్వండి లేదా ఈ అభ్యాసాన్ని రద్దు చేయండి.",
    edit: "వివరాలు జోడించండి లేదా సవరించండి", cancel: "రద్దు చేయండి",
    confirmed: "అభ్యాస సమీక్ష నిర్ధారించబడింది.",
    cancelled: "అభ్యాస సమీక్ష రద్దు చేయబడింది.",
  },
  "ml-IN": {
    clarification: "കൂടുതൽ വിവരങ്ങൾ നൽകുക അല്ലെങ്കിൽ ഈ പരിശീലന ഘട്ടം റദ്ദാക്കുക.",
    edit: "വിവരം ചേർക്കുക അല്ലെങ്കിൽ തിരുത്തുക", cancel: "റദ്ദാക്കുക",
    confirmed: "പരിശീലന അവലോകനം സ്ഥിരീകരിച്ചു.",
    cancelled: "പരിശീലന അവലോകനം റദ്ദാക്കി.",
  },
} satisfies Record<Locale, Record<string, string>>;

function intakeExchange(turn: PracticeTurn, existing: Exchange | undefined, revision: number, decision?: PracticeDecision): Exchange {
  const edit = decision?.decision === "edit" ? decision : undefined;
  const reviewedText = edit?.reviewedText ?? turn.reviewedText;
  const requestId = edit?.requestId ?? turn.requestId;
  const field = edit?.field ?? existing?.intakePrompt;
  const draft = updateIntake(reviewedText, existing?.intake, field);
  const prompt = !draft.reason ? "reason" : !draft.onset ? "onset" : undefined;
  const labels = intakeCopy[turn.locale];
  const readback = intakeSections(draft, turn.locale).map(({ label, text }) => `${label}: ${text}`).join("\n");
  return {
    requestId, reviewedText, generatedText: edit ? edit.generatedText : turn.generatedText,
    intake: draft, intakePrompt: prompt,
    reply: {
      responseId: requestId, locale: turn.locale, sourceRefs: [],
      replyText: prompt === "reason" ? labels.askReason : prompt === "onset" ? labels.askOnset : readback,
      ...(prompt ? {} : { pendingDecision: {
        decisionId: existing?.reply.pendingDecision?.decisionId ?? requestId, revision, readbackText: reviewedText, kind: "review",
      } }),
    },
  };
}

export function createPracticeGraph(checkpointer: BaseCheckpointSaver, interpret = interpretTurn) {
  async function reviewExchange(turn: PracticeTurn, decisionId: string, revision: number): Promise<Exchange> {
    const interpreted = await interpret(turn.reviewedText, turn.locale, turn.targetLocale);
    const needsDetail = interpreted.intent === "clarify";
    const translation = interpreted.intent === "translate" && turn.targetLocale && turn.targetLocale !== turn.locale
      ? interpreted.translatedText : null;
    const reply: ConversationReply = {
      responseId: turn.requestId,
      replyText: needsDetail ? copy[turn.locale].clarification : translation ?? turn.reviewedText,
      locale: translation && turn.targetLocale ? turn.targetLocale : turn.locale,
      sourceRefs: [],
      pendingDecision: {
        decisionId, revision, readbackText: turn.reviewedText,
        kind: needsDetail ? "clarification" : "review",
      },
    };
    if (needsDetail) reply.clarificationChoices = [
      { label: copy[turn.locale].edit, decision: "edit" },
      { label: copy[turn.locale].cancel, decision: "cancel" },
    ];
    return {
      requestId: turn.requestId, reviewedText: turn.reviewedText, generatedText: turn.generatedText,
      extractedText: interpreted.extractedText, reply,
    };
  }

  async function prepare({ turn, exchanges }: typeof State.State) {
    if (turn.personalScope) return { exchanges: [await personalRecordExchange(turn, exchanges)] };
    if (turn.careScope) {
      const lastRecapId = exchanges.findLast(({ reply }) => reply.recap)?.reply.recap?.encounterId;
      return { exchanges: [await followUpExchange(turn, undefined, undefined, lastRecapId)] };
    }
    if (turn.consultation) return { exchanges: [
      consultationReview(turn, turn.requestId, turn.consultation.revision),
    ] };
    if (turn.recordScope) return { exchanges: [await recordExchange(turn, exchanges)] };
    if (turn.intakeScope) return { exchanges: [
      intakeExchange(turn, exchanges.at(-1), exchanges.length + 1),
    ] };
    return { exchanges: [await reviewExchange(turn, turn.requestId, 1)] };
  }

  async function review({ turn, exchanges }: typeof State.State) {
    const latest = exchanges.at(-1)!;
    const pending = latest.reply.pendingDecision!;
    const decision = interrupt(pending) as PracticeDecision;
    const { requestId } = decision;
    if (turn.personalScope) return { exchanges: [await personalRecordExchange(turn, exchanges, decision)] };
    if (turn.careScope) return { exchanges: [await followUpExchange(turn, latest, decision)] };
    if (turn.consultation) return { exchanges: [await decideConsultation(turn, latest, decision, interpret)] };
    if (turn.recordScope) return { exchanges: [await recordExchange(turn, exchanges, decision)] };
    if (turn.intakeScope) {
      if (decision.decision === "edit") return { exchanges: [
        intakeExchange(turn, latest, pending.revision + 1, decision),
      ] };
      const scope = turn.intakeScope;
      const submittedIntakeId = decision.decision === "confirm"
        ? await submitIntake(scope, turn.locale, pending.revision, exchanges)
        : undefined;
      if (decision.decision === "confirm" && !submittedIntakeId) throw new Error("Intake handoff could not be saved.");
      return { exchanges: [{
        requestId, reviewedText: decision.spokenText, generatedText: decision.generatedText,
        reply: {
          responseId: requestId, locale: turn.locale, sourceRefs: [] as [],
          replyText: submittedIntakeId ? intakeCopy[turn.locale].sent : intakeCopy[turn.locale].cancelled,
          ...(submittedIntakeId ? { submittedIntakeId } : { intakeCancelled: true as const }),
        },
      }] };
    }
    if (decision.decision === "edit") {
      const revision = await reviewExchange({
        ...turn, requestId, reviewedText: decision.reviewedText,
        generatedText: decision.generatedText ?? latest.generatedText,
      }, pending.decisionId, pending.revision + 1);
      return { exchanges: [revision] };
    }
    return { exchanges: [{
      requestId, reviewedText: decision.spokenText, generatedText: decision.generatedText,
      reply: {
        responseId: requestId, locale: turn.locale, sourceRefs: [] as [],
        replyText: decision.decision === "confirm" ? copy[turn.locale].confirmed : copy[turn.locale].cancelled,
      },
    }] };
  }

  return new StateGraph(State)
    .addNode("prepare", prepare)
    .addNode("review", review)
    .addEdge(START, "prepare")
    .addConditionalEdges("prepare", ({ exchanges }) => exchanges.at(-1)?.reply.pendingDecision ? "review" : END)
    .addConditionalEdges("review", ({ exchanges }) => exchanges.at(-1)?.reply.pendingDecision ? "review" : END)
    .compile({ checkpointer });
}

export const resumePractice = (decision: PracticeDecision) => new Command<PracticeDecision, typeof State.Update, "review">({ resume: decision });
