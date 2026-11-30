import type { PatientVisitScope } from "../care/access";
import { searchRecords, sourceReference } from "../consultation/search";
import type { ClinicalDocument } from "../data";
import type { ConversationReply, Exchange, Turn } from "../voice/contracts";
import type { PracticeDecision } from "../voice/graph";
import { translate } from "../ui-copy";
import {
  activePrescriptions, firstReminderDay, medicationInstruction, personalRecords, recordGuard,
  saveCareTeamQuestion, saveReminder,
} from "./service";
import type { RecordPlan } from "./types";

export type PersonalRecordTurn = Turn & {
  generatedText?: string;
  personalScope?: PatientVisitScope & { conversationId: string };
};

const medicineQuery = /\b(?:prescription|medicine|medication|tablets?)\b|दवा|पर्चा|पर्चे|प्रिस्क्रिप्शन|ಔಷಧ|ಮದ್ದು|ಪ್ರಿಸ್ಕ್ರಿಪ್ಷನ್/iu;
const specificallyPrescription = /\bprescription\b|पर्चा|पर्चे|प्रिस्क्रिप्शन|ಔಷಧ ಚೀಟಿ|ಪ್ರಿಸ್ಕ್ರಿಪ್ಷನ್/iu;
const wantsReminder = /\breminder\b|याद दिला|रिमाइंडर|ಜ್ಞಾಪನೆ|ನೆನಪಿಸಿ/iu;
const needsInterpretation = /\b(?:interpret|explain|what does .* mean|should i|is (?:it|this) (?:normal|serious|safe)|(?:ask|send|message).*care team|question for (?:my|the) (?:doctor|care team))\b|इसका (?:क्या )?(?:मतलब|अर्थ)|समझाइए|देखभाल टीम.*(?:सवाल|भेज)|ಅರ್ಥವೇನು|ವಿವರಿಸಿ|ಆರೈಕೆ ತಂಡ.*(?:ಪ್ರಶ್ನೆ|ಕಳುಹಿಸಿ)/iu;
const followUpSection = /follow[- ]?up|[फ़फ]ॉलो.?अप|अगली मुलाक़?ात|ಮುಂದಿನ ಭೇಟಿ/iu;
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
  const t = (text: string) => translate(turn.locale, text);
  const reply: ConversationReply = { responseId: requestId, locale: turn.locale, replyText: "", sourceRefs: [] };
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
    reply.replyText = t(unavailable);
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
      reply.replyText += `\n${t("The patient can send a question from their portal.")}`;
      return;
    }
    if (!sources.length) {
      reply.replyText = t("Open a report or prescription first so the question can include its source.");
      return;
    }
    reply.replyText = [reply.replyText, t("Review this question for your care team."), text].filter(Boolean).join("\n");
    confirm({ kind: "question", question: text, sourceIds: sources.map(({ _id }) => _id) }, text);
  }

  function showDocument(document: ClinicalDocument, text: string) {
    setSources(reply, [document]);
    reply.openedSourceId = document._id;
    const source = sourceReference(document);
    const citation = `${source.title} · ${source.date}`;
    if (document.status === "pending") {
      reply.replyText = `${citation}\n${t("This report is pending.")}`;
    } else if (needsInterpretation.test(text)) {
      reply.replyText = citation;
      question(text, [document]);
    } else {
      const relevant = followUpSection.test(text) ? document.sections.filter(({ label }) => followUpSection.test(label)) : document.sections;
      if (relevant.length) {
        reply.locale = document.locale ?? "en-IN";
        reply.replyText = [citation, ...relevant.map(({ label, text }) => `${label}: ${text}`)].join("\n");
      } else reply.replyText = `${citation}\n${t(followUpSection.test(text)
        ? "This document has no recorded follow-up section." : "There are no recorded sections.")}`;
    }
  }

  function medication(name: string, reminderRequested = false) {
    const prescribed = medicationInstruction(documents, name);
    if (!prescribed) {
      reply.replyText = t("There are no recorded instructions for that medicine in the available prescriptions.");
      const latestPrescription = activePrescriptions(documents)[0];
      if (latestPrescription) question(t("Please clarify the recorded instructions for {medicine}.").replace("{medicine}", () => name), [latestPrescription]);
      return;
    }
    const { latest, matches, differs, dailyTime } = prescribed;
    const citation = sourceReference(latest.document);
    const sources = differs ? matches.map(({ document }) => document) : [latest.document];
    setSources(reply, sources);
    reply.openedSourceId = latest.document._id;
    if (!differs && needsInterpretation.test(query)) {
      question(query, sources);
      return;
    }
    if (differs || !latest.medication.instructions.trim()) {
      reply.replyText = t(differs ? "The active prescriptions disagree. Ask your care team to clarify the schedule."
        : "This prescription does not contain recorded instructions for that medicine.");
      reply.replyText += matches.map(({ document, medication }) =>
        `\n${sourceReference(document).date} · ${medication.name}: ${medication.instructions}`,
      ).join("");
      question(t(differs ? "My records contain different instructions for {medicine}. Which instructions should I follow?"
        : "My records contain incomplete instructions for {medicine}. Which instructions should I follow?").replace("{medicine}", () => name), sources);
      return;
    }
    reply.replyText = `${citation.title} · ${citation.date}\n${latest.medication.name}: ${latest.medication.instructions}`;
    if (!dailyTime) {
      question(t("Please clarify the exact schedule for {medicine} in my prescription.").replace("{medicine}", () => name), sources);
      return;
    }
    if (scope.actorRole === "patient" && reminderRequested) {
      const startsOn = firstReminderDay(dailyTime);
      const preview = `${name} · ${t("daily at {time} IST · starts {date}").replace("{time}", dailyTime).replace("{date}", startsOn)}`;
      reply.replyText += `\n${t("Confirm this in-app reminder.")}\n${preview}`;
      confirm({ kind: "reminder", medication: name, sourceId: latest.document._id, dailyTime, startsOn }, preview);
    } else {
      reply.locale = latest.document.locale ?? "en-IN";
      if (scope.actorRole === "patient") {
        result.recordPlan = { kind: "instructions", medication: name, sourceId: latest.document._id, dailyTime };
        reply.canSetReminder = true;
      }
    }
  }

  function sourcesStillMatch() {
    return (latest?.reply.recordGuards ?? []).every((guard) => documents.some(
      (doc) => doc._id === guard.id && recordGuard(doc).fingerprint === guard.fingerprint,
    ));
  }

  if (decision?.decision === "cancel") {
    reply.replyText = t("The request was discarded.");
  } else if (decision?.decision === "confirm" && previous?.kind === "reminder") {
    const saved = sourcesStillMatch() && await saveReminder(scope, previous);
    reply.replyText = saved ? t("In-app reminder set for {medicine}.").replace("{medicine}", () => saved.medication) : t(unavailable);
    const source = saved && documents.find(({ _id }) => _id === saved.sourceId);
    if (source) setSources(reply, [source]);
  } else if (decision?.decision === "confirm" && previous?.kind === "question") {
    const saved = sourcesStillMatch() && await saveCareTeamQuestion(scope, `${scope.conversationId}/${requestId}`, previous);
    reply.replyText = saved ? t("Your question was sent to the care team.") : t(unavailable);
  } else if (decision?.decision === "edit" && previous?.kind === "question") {
    const sources = documents.filter(({ _id }) => previous.sourceIds.includes(_id));
    if (sources.length !== previous.sourceIds.length) reply.replyText = t(unavailable);
    else question(query, sources);
  } else if (decision?.decision === "choose" && previous?.kind === "medicine") {
    const name = previous.choices[Number(decision.optionId)];
    if (name) medication(name, wantsReminder.test(turn.reviewedText));
    else reply.replyText = t(unavailable);
  } else if (decision?.decision === "choose" && previous?.kind === "document") {
    const document = documents.find(({ _id }) => _id === decision.optionId && previous.choices.includes(_id));
    if (document) showDocument(document, previous.query);
    else reply.replyText = t(unavailable);
  } else if (wantsReminder.test(query) && !medicineQuery.test(query) && previous?.kind === "instructions") {
    medication(previous.medication, true);
  } else if (medicineQuery.test(query) && (!needsInterpretation.test(query) || specificallyPrescription.test(query))) {
    const prescription = activePrescriptions(documents)[0];
    const names = [...new Set(prescription?.medications?.map(({ name }) => name) ?? [])];
    const name = names.find((name) => query.toLowerCase().includes(name.toLowerCase()));
    if (name) medication(name, wantsReminder.test(query));
    else if (names.length) {
      setSources(reply, [prescription]);
      reply.replyText = [t("Which medicine do you mean?"), ...names.map((value, index) => `${index + 1}. ${value}`)].join("\n");
      result.recordPlan = { kind: "medicine", choices: names };
      needsChoice(reply, names.map((label, index) => ({ id: String(index), label })), decisionId, revision);
    } else if (prescription) {
      question(t("Please clarify the medicines and instructions recorded in my latest prescription."), [prescription]);
    } else reply.replyText = t("A current prescription is unavailable.");
  } else {
    const search = followUpSection.test(query) && !/report|(?:visit|consultation) note/iu.test(query) ? `visit note ${query}` : query;
    const matches = searchRecords(search, records, lastSource).filter(({ type }) => ["report", "visit-note", "prescription"].includes(type));
    if (!matches.length && needsInterpretation.test(query)) {
      const last = documents.find(({ _id }) => _id === lastSource);
      question(query, last ? [last] : []);
    } else if (!matches.length) {
      reply.replyText = t("No matching record is available. Ask for a report, visit note, or prescription.");
    } else if (matches.length === 1) {
      showDocument(matches[0], query);
    } else {
      setSources(reply, matches);
      reply.replyText = [t("Several dated records match. Choose a title or option number."),
        ...matches.map((doc, index) => `${index + 1}. ${doc.title} · ${sourceReference(doc).date}`)].join("\n");
      result.recordPlan = { kind: "document", choices: matches.map(({ _id }) => _id), query };
      needsChoice(reply, matches.map((doc) => ({ id: doc._id, label: `${doc.title} · ${sourceReference(doc).date}` })), decisionId, revision);
    }
  }
  return result;
}
