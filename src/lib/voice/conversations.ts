import { isPatientActor, patientVisit, type PatientVisitScope } from "../care/access";
import { personalRecords, recordGuard } from "../records/service";
import { randomUUID } from "node:crypto";
import { MongoDBSaver } from "@langchain/langgraph-checkpoint-mongodb";
import { sharedRecap } from "../care/recaps";
import { collection, database, mongoClient, type Actor, type Conversation } from "../data";
import { recordScope, scopedRecords, sourceReference, spokenOption, spokenRecordChoice } from "../consultation/search";
import { staffEncounter } from "../intake/service";
import { spokenCorrection } from "../intake/draft";
import { isSupportedLocale, preferredLocale, type Locale } from "../locales";
import { getWorkspace } from "../workspace";
import type { Decision, RecordedExchange, Turn } from "./contracts";
import { createPracticeGraph, resumePractice, type PracticeDecision } from "./graph";

export class ConversationError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

let graph: Promise<ReturnType<typeof createPracticeGraph>> | undefined;

function workflow() {
  return graph ??= (async () => {
    const saver = new MongoDBSaver({ client: mongoClient(), dbName: database().databaseName });
    await saver.setup();
    return createPracticeGraph(saver);
  })().catch((error: unknown) => {
    graph = undefined;
    throw error;
  });
}

function config(conversation: Conversation) {
  return { configurable: { thread_id: conversation.threadId } };
}

type Scope = Pick<Conversation, "patientId" | "encounterId" | "surface">;

function scopeFor(actorId: string, role: Conversation["role"], scope: Scope): PatientVisitScope | undefined {
  if (isPatientActor(role) && scope.patientId && scope.encounterId) {
    return { actorId, actorRole: role, patientId: scope.patientId, encounterId: scope.encounterId };
  }
}

async function requireScope(actor: Actor, scope: Scope) {
  if (scope.surface === "consultation" || scope.surface === "record-search") {
    const encounter = scope.encounterId && await staffEncounter(actor, scope.encounterId);
    if (!encounter || encounter.patientId !== scope.patientId) throw new ConversationError(404, "Staff encounter unavailable.");
    return;
  }
  if (scope.surface === "intake" || scope.surface === "follow-up" || scope.surface === "personal-records") {
    const visit = scopeFor(actor._id, actor.role, scope);
    const permission = scope.surface === "intake" ? "intake" : scope.surface === "follow-up" ? "booking" : "records";
    if (!visit || !await patientVisit(visit, permission)) {
      throw new ConversationError(404, "Patient encounter unavailable.");
    }
    return;
  }
  if ((scope.patientId || scope.encounterId) && !await getWorkspace(actor, scope.patientId, scope.encounterId)) {
    throw new ConversationError(404, "Conversation unavailable.");
  }
}

export async function createConversation(actor: Actor, input: Scope & { locale: Locale }) {
  await requireScope(actor, input);
  const conversation: Conversation = {
    _id: randomUUID(), threadId: randomUUID(), actorId: actor._id, role: actor.role, locale: input.locale,
    surface: input.surface ?? "practice",
    ...(input.patientId ? { patientId: input.patientId } : {}),
    ...(input.encounterId ? { encounterId: input.encounterId } : {}),
  };
  await collection("conversations").insertOne(conversation);
  return conversation._id;
}

export async function requireConversation(actor: Actor, id: string) {
  const conversation = await collection("conversations").findOne({ _id: id, actorId: actor._id, role: actor.role });
  if (!conversation) throw new ConversationError(404, "Conversation unavailable.");
  await requireScope(actor, conversation);
  return conversation;
}

export async function readConversation(conversation: Conversation) {
  const state = await (await workflow()).getState(config(conversation));
  const exchanges: RecordedExchange[] = state.values.exchanges ?? [];
  const turn = state.values.turn;
  const archived = !isSupportedLocale(conversation.locale) || (turn &&
    (!isSupportedLocale(turn.locale) || (turn.targetLocale && !isSupportedLocale(turn.targetLocale))))
    || exchanges.some(({ reply }) =>
      (conversation.surface !== "personal-records" && !isSupportedLocale(reply.locale)) || Boolean(reply.consultation &&
        (!isSupportedLocale(reply.consultation.sourceLocale) || !isSupportedLocale(reply.consultation.targetLocale))));
  return { archived: Boolean(archived), exchanges: await visibleHistory(conversation, exchanges) };
}

async function visibleHistory(conversation: Conversation, exchanges: RecordedExchange[]) {
  const visit = scopeFor(conversation.actorId, conversation.role, conversation);
  if (conversation.surface === "personal-records" && visit) {
    const records = await personalRecords(visit);
    const fingerprints = new Map((records?.documents ?? []).map((doc) => [doc._id, recordGuard(doc).fingerprint]));
    return exchanges.map((stored) => {
      const exchange = { ...stored };
      delete exchange.recordPlan;
      const { reply } = exchange;
      // The plan remains in the graph; the browser gets only reviewed results and permitted options.
      if (!reply.recordGuards?.some(({ id, fingerprint }) => fingerprints.get(id) !== fingerprint)) return exchange;
      return { ...exchange, reply: { responseId: reply.responseId, locale: "en-IN", sourceRefs: [],
        pendingDecision: reply.pendingDecision ? { ...reply.pendingDecision, readbackText: "" } : undefined,
        replyText: "This record has changed or is no longer available." } satisfies RecordedExchange["reply"] };
    });
  }
  if (conversation.surface === "follow-up" && conversation.patientId) {
    const hasRecords = visit && await patientVisit(visit, "records");
    const patientId = conversation.patientId;
    const ids = [...new Set(exchanges.flatMap(({ reply }) => reply.recap ? [reply.recap.encounterId] : []))];
    const visible = new Map(await Promise.all(ids.map(async (id) => [id, await sharedRecap(patientId, id)] as const)));
    return exchanges.map((exchange) => {
      const { recap } = exchange.reply;
      return !recap || (hasRecords && visible.get(recap.encounterId)?.revision === recap.revision)
        ? exchange : { ...exchange, reply: { ...exchange.reply, recap: undefined } };
    });
  }
  if (conversation.surface !== "record-search" || !exchanges.some(({ reply }) => reply.sourceRefs.length)) return exchanges;
  const scope = recordScope(conversation);
  const records = scope && await scopedRecords(scope);
  const visible = new Map(((records && records.documents) ?? []).map((record) => [record._id, sourceReference(record)]));
  return exchanges.map((exchange) => {
    const { reply } = exchange;
    if (!reply.sourceRefs.length) return exchange;
    const sourceRefs = reply.sourceRefs.flatMap(({ id }) => visible.get(id) ?? []);
    const openedSourceId = reply.openedSourceId && visible.has(reply.openedSourceId) ? reply.openedSourceId : undefined;
    return { ...exchange, reply: { ...reply, sourceRefs, openedSourceId } };
  });
}

export function requireWritableConversation(archived: boolean) {
  if (archived) {
    throw new ConversationError(409, "This conversation is read-only because its speaking language has changed.");
  }
}

async function generatedTextFor(conversationId: string, transcriptionId?: string) {
  if (!transcriptionId) return undefined;
  const transcription = await collection("transcriptions").findOne({
    _id: transcriptionId, conversationId, expiresAt: { $gt: new Date() },
  });
  if (!transcription) throw new ConversationError(404, "Transcript unavailable.");
  return transcription.generatedText;
}

export async function advanceConversation(conversation: Conversation, operation: Turn | Decision) {
  const store = collection("conversations");
  const token = randomUUID();
  const locked = await store.findOneAndUpdate({
    _id: conversation._id,
    $or: [{ lease: { $exists: false } }, { "lease.expiresAt": { $lte: new Date() } }],
  }, {
    $set: { lease: { token, expiresAt: new Date(Date.now() + 120_000) } },
  });
  if (!locked) throw new ConversationError(409, "A turn is already being processed. Reload or try again.");

  try {
    const thread = config(conversation);
    const graph = await workflow();
    const { archived, exchanges: history } = await readConversation(conversation);
    const previous = history.find(({ requestId }) => requestId === operation.requestId);
    if (previous) return previous.reply;
    requireWritableConversation(archived);
    const latest = history.at(-1);
    const pending = latest?.reply.pendingDecision;
    const intake = conversation.surface === "intake";
    const care = conversation.surface === "follow-up";
    const personal = conversation.surface === "personal-records";
    const consultation = conversation.surface === "consultation";
    const searching = conversation.surface === "record-search";
    if (intake && (latest?.reply.submittedIntakeId || latest?.reply.intakeCancelled)) {
      throw new ConversationError(409, "This intake is closed.");
    }

    let decision: PracticeDecision | undefined;
    if ("decision" in operation) {
      if (operation.decision === "choose" && !(care || personal)) throw new ConversationError(400, "Appointment selection is unavailable here.");
      if (operation.decision === "select" && !searching) throw new ConversationError(400, "Record selection is unavailable here.");
      if (intake && operation.decision === "edit" && !operation.field) {
        throw new ConversationError(400, "Choose which intake detail to correct.");
      }
      decision = operation.decision === "edit"
        ? { ...operation, generatedText: await generatedTextFor(conversation._id, operation.transcriptionId) }
        : operation;
    } else if (operation.decisionId && operation.revision) {
      if (!pending || pending.decisionId !== operation.decisionId || pending.revision !== operation.revision) {
        throw new ConversationError(409, "This review has changed. Reload to see the current version.");
      }
      const word = operation.reviewedText.toLowerCase().replace(/[.!?।。]+$/u, "").trim();
      const yes = ["yes", "confirm", "हाँ", "हां", "पुष्टि करें", "ಹೌದು", "ದೃಢೀಕರಿಸಿ"];
      const no = ["cancel", "no", "नहीं", "रद्द करें", "ಇಲ್ಲ", "ರದ್ದುಮಾಡಿ"];
      if (yes.includes(word) || no.includes(word)) {
        decision = {
          decision: yes.includes(word) ? "confirm" : "cancel",
          requestId: operation.requestId, decisionId: operation.decisionId, revision: operation.revision,
          spokenText: operation.reviewedText, generatedText: await generatedTextFor(conversation._id, operation.transcriptionId),
        };
      } else if (pending.kind === "care-choice") {
        const options = latest.reply.careOptions ?? [];
        const phrase = operation.reviewedText.toLowerCase();
        const named = personal ? options.filter(({ label }) => phrase.includes(label.toLowerCase().split(" · ")[0])) : [];
        const optionId = spokenOption(operation.reviewedText, options) ?? (named.length === 1 ? named[0].id : undefined);
        if (!optionId) throw new ConversationError(409, "Choose or say an option number.");
        decision = { decision: "choose", requestId: operation.requestId, decisionId: operation.decisionId, revision: operation.revision,
          optionId, spokenText: operation.reviewedText, generatedText: await generatedTextFor(conversation._id, operation.transcriptionId) };
      } else if (pending.kind === "record-choice") {
        const sourceId = spokenRecordChoice(operation.reviewedText, latest.reply.sourceRefs);
        if (!sourceId) throw new ConversationError(409, "Choose a title or say its option number.");
        decision = { decision: "select", requestId: operation.requestId, decisionId: operation.decisionId,
          revision: operation.revision, sourceId, spokenText: operation.reviewedText,
          generatedText: await generatedTextFor(conversation._id, operation.transcriptionId) };
      } else {
        const field = intake ? spokenCorrection(operation.reviewedText) : undefined;
        if (!field) throw new ConversationError(409, "Confirm, cancel, or choose Edit to change the reviewed text.");
        decision = { decision: "edit", requestId: operation.requestId, decisionId: operation.decisionId,
          revision: operation.revision, field, reviewedText: operation.reviewedText,
          generatedText: await generatedTextFor(conversation._id, operation.transcriptionId) };
      }
    }

    if (decision) {
      if (!pending || pending.decisionId !== decision.decisionId || pending.revision !== decision.revision) {
        throw new ConversationError(409, "This review has changed. Reload to see the current version.");
      }
      if (decision.decision === "confirm" && pending.kind !== "review") {
        throw new ConversationError(409, "Add more detail before confirming this turn.");
      }
      if (decision.decision === "select" && (pending.kind !== "record-choice"
        || !latest.reply.sourceRefs.some(({ id }) => id === decision.sourceId))) {
        throw new ConversationError(409, "That record is unavailable for this choice.");
      }
      if (decision.decision === "choose" && (pending.kind !== "care-choice"
        || !latest.reply.careOptions?.some(({ id }) => id === decision.optionId))) {
        throw new ConversationError(409, "That option is unavailable for this choice.");
      }
      await graph.invoke(resumePractice(decision), thread);
    } else if (!("decision" in operation)) {
      if (pending) throw new ConversationError(409, "Resolve the current review before sending another turn.");
      if (intake && history[0] && operation.locale !== history[0].reply.locale) {
        throw new ConversationError(409, "Continue the intake in the selected speaking language.");
      }
      const generatedText = await generatedTextFor(conversation._id, operation.transcriptionId);
      const visit = scopeFor(conversation.actorId, conversation.role, conversation);
      const intakeScope = intake && visit ? { id: conversation._id, ...visit } : undefined;
      const consultationTurn = consultation ? await prepareConsultation(conversation, operation, history) : undefined;
      await graph.invoke({ turn: {
        ...operation, locale: consultationTurn?.sourceLocale ?? operation.locale, generatedText, intakeScope, consultation: consultationTurn,
        careScope: care && visit ? { conversationId: conversation._id, ...visit } : undefined,
        personalScope: personal && visit ? { conversationId: conversation._id, ...visit } : undefined,
        recordScope: searching ? recordScope(conversation) : undefined,
      } }, thread);
    }
    const updated = (await readConversation(conversation)).exchanges.at(-1);
    if (!updated) throw new Error("Workflow completed without a response.");
    return updated.reply;
  } finally {
    await store.updateOne({ _id: conversation._id, "lease.token": token }, { $unset: { lease: "" } });
  }
}


async function prepareConsultation(conversation: Conversation, turn: Turn, history: RecordedExchange[]) {
  if (!turn.speaker) throw new ConversationError(400, "Choose who is speaking.");
  const patient = await collection("patients").findOne({ _id: conversation.patientId });
  const staff = await collection("accounts").findOne({ _id: conversation.actorId, role: conversation.role });
  if (!patient || !staff) throw new ConversationError(404, "Consultation unavailable.");

  const previous = turn.correctsResponseId
    ? history.find(({ reply }) => reply.responseId === turn.correctsResponseId)?.reply.consultation
    : undefined;
  if (turn.correctsResponseId) {
    const active = previous && history.findLast(({ reply }) => reply.consultation?.turnId === previous.turnId
      && (reply.consultation.status === "translated" || reply.consultation.status === "unclear"));
    if (active?.reply.responseId !== turn.correctsResponseId || previous?.speaker !== turn.speaker) {
      throw new ConversationError(409, "This turn has changed. Reload to see the current translation.");
    }
  }
  return {
    speaker: turn.speaker, turnId: previous?.turnId ?? turn.requestId, revision: (previous?.revision ?? 0) + 1,
    sourceLocale: preferredLocale(previous?.sourceLocale ?? (turn.speaker === "patient" ? patient.locale : staff.locale)) ?? "en-IN",
    targetLocale: preferredLocale(previous?.targetLocale ?? (turn.speaker === "patient" ? staff.locale : patient.locale)) ?? "en-IN",
  };
}
