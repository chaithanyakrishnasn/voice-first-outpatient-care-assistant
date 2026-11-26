import type { PatientVisitScope } from "../care/access";
import { searchRecords, sourceReference } from "../consultation/search";
import type { ClinicalDocument } from "../data";
import type { ConversationReply, Exchange, Turn } from "../voice/contracts";
import type { PracticeDecision } from "../voice/graph";
import {
  activePrescriptions, firstReminderDay, medicationInstruction, personalRecords, recordGuard,
  saveCareTeamQuestion, saveReminder,
} from "./service";
import type { RecordPlan } from "./types";

export type PersonalRecordTurn = Turn & {
  generatedText?: string;
  personalScope?: PatientVisitScope & { conversationId: string };
};

const medicineQuery = /\b(?:prescription|medicine|medication|tablets?)\b|మందు|ప్రిస్క్రిప్షన్|മരുന്ന്|പ്രിസ്ക്രിപ്ഷൻ/iu;
const specificallyPrescription = /\bprescription\b|ప్రిస్క్రిప్షన్|പ്രിസ്ക്രിപ്ഷൻ/iu;
const wantsReminder = /\breminder\b|గుర్తు చేయ|ഓർമ്മിപ്പി/iu;
const needsInterpretation = /\b(?:interpret|explain|what does .* mean|should i|is (?:it|this) (?:normal|serious|safe)|(?:ask|send|message).*care team|question for (?:my|the) (?:doctor|care team))\b|అర్థం ఏమిటి|എന്താണ് അർത്ഥം/iu;
const followUpSection = /follow[- ]?up|తదుపరి|തുടർ/iu;
const unavailable = "The source changed or access expired. Look it up again.";

function setSources(reply: ConversationReply, sources: ClinicalDocument[]) {
  const distinct = [...new Map(sources.map((source) => [source._id, source])).values()];
  reply.sourceRefs = distinct.map(sourceReference);
  reply.recordGuards = distinct.map(recordGuard);
}

function needsChoice(reply: ConversationReply, choices: { id: string; label: string }[], decisionId: string, revision: number) {
  reply.careOptions = choices;
  reply.pendingDecision = { decisionId, revision, readbackText: reply.replyText, kind: "care-choice" };
}

export async function personalRecordExchange(turn: PersonalRecordTurn, exchanges: Exchange[], decision?: PracticeDecision): Promise<Exchange> {
  const scope = turn.personalScope!;
  const latest = exchanges.at(-1);
  const requestId = decision?.requestId ?? turn.requestId;
  const reply: ConversationReply = { responseId: requestId, locale: "en-IN", replyText: "", sourceRefs: [] };
  const query = decision?.decision === "edit" ? decision.reviewedText : turn.reviewedText;
  const result: Exchange = {
    requestId, reply, reviewedText: decision ? (decision.decision === "edit" ? query : decision.spokenText) : query,
    generatedText: decision ? decision.generatedText : turn.generatedText,
  };
  const previous = latest?.recordPlan;
  const pending = latest?.reply.pendingDecision;
  const decisionId = pending?.decisionId ?? requestId;
  const revision = (pending?.revision ?? 0) + 1;
  const records = await personalRecords(scope);
  if (!records) {
    reply.replyText = unavailable;
    return result;
  }
  const documents = records.documents;
  const lastSource = exchanges.findLast(({ reply }) => reply.openedSourceId)?.reply.openedSourceId;

  function confirm(plan: RecordPlan, text: string) {
    result.recordPlan = plan;
    if (plan.kind === "question" || plan.kind === "reminder") reply.recordAction = plan.kind;
    reply.pendingDecision = { decisionId, revision, readbackText: text, kind: "review" };
  }

  function question(text: string, sources: ClinicalDocument[]) {
    setSources(reply, sources);
    if (scope.actorRole === "caregiver") {
      reply.replyText += "\nThe patient can send a question from their portal.";
      return;
    }
    if (!sources.length) {
      reply.replyText = "Open a report or prescription first so the question can include its source.";
      return;
    }
    reply.replyText = [reply.replyText, "Review this question for your care team.", text].filter(Boolean).join("\n");
    confirm({ kind: "question", question: text, sourceIds: sources.map(({ _id }) => _id) }, text);
  }

  function showDocument(document: ClinicalDocument, text: string) {
    setSources(reply, [document]);
    reply.openedSourceId = document._id;
    const source = sourceReference(document);
    const citation = `${source.title} · ${source.date}`;
    if (document.status === "pending") {
      reply.replyText = `${citation}\nThis report is pending.`;
    } else if (needsInterpretation.test(text)) {
      reply.replyText = citation;
      question(text, [document]);
    } else {
      const relevant = followUpSection.test(text) ? document.sections.filter(({ label }) => followUpSection.test(label)) : document.sections;
      reply.locale = document.locale ?? "en-IN";
      reply.replyText = [citation, ...relevant.map(({ label, text }) => `${label}: ${text}`)].join("\n");
      if (!relevant.length) reply.replyText += followUpSection.test(text)
        ? "\nThis document has no recorded follow-up section." : "\nThere are no recorded sections.";
    }
  }

  function medication(name: string, reminderRequested = false) {
    const prescribed = medicationInstruction(documents, name);
    if (!prescribed) {
      reply.replyText = "There are no recorded instructions for that medicine in the available prescriptions.";
      const latestPrescription = activePrescriptions(documents)[0];
      if (latestPrescription) question(`Please clarify the recorded instructions for ${name}.`, [latestPrescription]);
      return;
    }
    const { latest, matches, differs, dailyTime } = prescribed;
    const citation = sourceReference(latest.document);
    const sources = differs ? matches.map(({ document }) => document) : [latest.document];
    setSources(reply, sources);
    reply.openedSourceId = latest.document._id;
    reply.locale = latest.document.locale ?? "en-IN";
    if (!differs && needsInterpretation.test(query)) {
      question(query, sources);
      return;
    }
    if (differs || !latest.medication.instructions.trim()) {
      reply.replyText = differs ? "The active prescriptions disagree. Ask your care team to clarify the schedule."
        : "This prescription does not contain recorded instructions for that medicine.";
      reply.replyText += matches.map(({ document, medication }) =>
        `\n${sourceReference(document).date} · ${medication.name}: ${medication.instructions}`,
      ).join("");
      question(`My records contain ${differs ? "different" : "incomplete"} instructions for ${name}. Which instructions should I follow?`, sources);
      return;
    }
    reply.replyText = `${citation.title} · ${citation.date}\n${latest.medication.name}: ${latest.medication.instructions}`;
    if (!dailyTime) {
      question(`Please clarify the exact schedule for ${name} in my prescription.`, sources);
      return;
    }
    if (scope.actorRole !== "patient") return;
    if (reminderRequested) {
      const startsOn = firstReminderDay(dailyTime);
      const preview = `${name} · daily at ${dailyTime} IST · starts ${startsOn}`;
      reply.replyText += `\nConfirm this in-app reminder.\n${preview}`;
      confirm({ kind: "reminder", medication: name, sourceId: latest.document._id, dailyTime, startsOn }, preview);
    } else {
      result.recordPlan = { kind: "instructions", medication: name, sourceId: latest.document._id, dailyTime };
      reply.canSetReminder = true;
    }
  }

  function sourcesStillMatch() {
    return (latest?.reply.recordGuards ?? []).every((guard) => documents.some(
      (doc) => doc._id === guard.id && recordGuard(doc).fingerprint === guard.fingerprint,
    ));
  }

  if (decision?.decision === "cancel") {
    reply.replyText = "The request was discarded.";
  } else if (decision?.decision === "confirm" && previous?.kind === "reminder") {
    const saved = sourcesStillMatch() && await saveReminder(scope, previous);
    reply.replyText = saved ? `In-app reminder set for ${saved.medication}.` : unavailable;
    const source = saved && documents.find(({ _id }) => _id === saved.sourceId);
    if (source) setSources(reply, [source]);
  } else if (decision?.decision === "confirm" && previous?.kind === "question") {
    const saved = sourcesStillMatch() && await saveCareTeamQuestion(scope, `${scope.conversationId}/${requestId}`, previous);
    reply.replyText = saved ? "Your question was sent to the care team." : unavailable;
  } else if (decision?.decision === "edit" && previous?.kind === "question") {
    const sources = documents.filter(({ _id }) => previous.sourceIds.includes(_id));
    if (sources.length !== previous.sourceIds.length) reply.replyText = unavailable;
    else question(query, sources);
  } else if (decision?.decision === "choose" && previous?.kind === "medicine") {
    const name = previous.choices[Number(decision.optionId)];
    if (name) medication(name, wantsReminder.test(turn.reviewedText));
    else reply.replyText = unavailable;
  } else if (decision?.decision === "choose" && previous?.kind === "document") {
    const document = documents.find(({ _id }) => _id === decision.optionId && previous.choices.includes(_id));
    if (document) showDocument(document, previous.query);
    else reply.replyText = unavailable;
  } else if (wantsReminder.test(query) && !medicineQuery.test(query) && previous?.kind === "instructions") {
    medication(previous.medication, true);
  } else if (medicineQuery.test(query) && (!needsInterpretation.test(query) || specificallyPrescription.test(query))) {
    const prescription = activePrescriptions(documents)[0];
    const names = [...new Set(prescription?.medications?.map(({ name }) => name) ?? [])];
    const name = names.find((name) => query.toLowerCase().includes(name.toLowerCase()));
    if (name) medication(name, wantsReminder.test(query));
    else if (names.length) {
      setSources(reply, [prescription]);
      reply.replyText = ["Which medicine do you mean?", ...names.map((value, index) => `${index + 1}. ${value}`)].join("\n");
      result.recordPlan = { kind: "medicine", choices: names };
      needsChoice(reply, names.map((label, index) => ({ id: String(index), label })), decisionId, revision);
    } else if (prescription) {
      question("Please clarify the medicines and instructions recorded in my latest prescription.", [prescription]);
    } else reply.replyText = "A current prescription is unavailable.";
  } else {
    const search = followUpSection.test(query) && !/report|(?:visit|consultation) note/iu.test(query) ? `visit note ${query}` : query;
    const matches = searchRecords(search, records, lastSource).filter(({ type }) => ["report", "visit-note", "prescription"].includes(type));
    if (!matches.length && needsInterpretation.test(query)) {
      const last = documents.find(({ _id }) => _id === lastSource);
      question(query, last ? [last] : []);
    } else if (!matches.length) {
      reply.replyText = "No matching record is available. Ask for a report, visit note, or prescription.";
    } else if (matches.length === 1) {
      showDocument(matches[0], query);
    } else {
      setSources(reply, matches);
      reply.replyText = ["Several dated records match. Choose a title or option number.",
        ...matches.map((doc, index) => `${index + 1}. ${doc.title} · ${sourceReference(doc).date}`)].join("\n");
      result.recordPlan = { kind: "document", choices: matches.map(({ _id }) => _id), query };
      needsChoice(reply, matches.map((doc) => ({ id: doc._id, label: `${doc.title} · ${sourceReference(doc).date}` })), decisionId, revision);
    }
  }
  return result;
}
