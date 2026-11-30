import { patientVisit } from "./access";
import { collection, type Locale } from "../data";
import type { ConversationReply, Exchange, Turn } from "../voice/contracts";
import type { PracticeDecision } from "../voice/graph";
import { availableSlots, commitAppointment, patientAppointments } from "./appointments";
import { appointmentDate, appointmentIntent, clinicDate, slotLabel, slotWindow, validIsoDate } from "./intent";
import { sharedRecap } from "./recaps";
import type { AppointmentAction, CarePlan, CareScope, RecapPart } from "./types";

export type FollowUpTurn = Turn & { generatedText?: string; careScope?: CareScope };

const messages = {
  "en-IN": { choices: "Choose an option by number.", appointment: "Which appointment do you mean?", confirm: "Confirm this appointment change.", unavailable: "No available slots match. Try another date or time.", noAppointments: "There are no matching upcoming appointments.", conflict: "This appointment or slot changed. No change was made. Ask again for current availability.", stopped: "The requested change was discarded.", booked: "Appointment booked.", rescheduled: "Appointment rescheduled.", cancelled: "Appointment cancelled.", recap: "Here are your clinician-approved visit instructions.", noRecap: "There is no shared visit recap available.", help: "Ask for visit instructions or to book, reschedule, or cancel an appointment." },
  "hi-IN": { choices: "विकल्प का नंबर चुनें।", appointment: "आपका मतलब किस अपॉइंटमेंट से है?", confirm: "अपॉइंटमेंट में इस बदलाव की पुष्टि करें।", unavailable: "कोई समय उपलब्ध नहीं है। दूसरी तारीख़ या समय आज़माएँ।", noAppointments: "मेल खाने वाला कोई आगामी अपॉइंटमेंट नहीं है।", conflict: "अपॉइंटमेंट या समय बदल गया है। आपका अनुरोध लागू नहीं हुआ। उपलब्ध समय फिर से पूछें।", stopped: "बदलाव का अनुरोध छोड़ दिया गया।", booked: "अपॉइंटमेंट बुक हो गया।", rescheduled: "अपॉइंटमेंट का समय बदल गया।", cancelled: "अपॉइंटमेंट रद्द हो गया।", recap: "ये आपके चिकित्सक से स्वीकृत निर्देश हैं।", noRecap: "मुलाक़ात का कोई साझा सारांश उपलब्ध नहीं है।", help: "मुलाक़ात के निर्देश माँगें या अपॉइंटमेंट बुक करें, बदलें या रद्द करें।" },
  "kn-IN": { choices: "ಆಯ್ಕೆಯ ಸಂಖ್ಯೆಯನ್ನು ತಿಳಿಸಿ.", appointment: "ನೀವು ಯಾವ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್ ಅನ್ನು ಉದ್ದೇಶಿಸಿದ್ದೀರಿ?", confirm: "ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್ ಬದಲಾವಣೆಯನ್ನು ದೃಢೀಕರಿಸಿ.", unavailable: "ಹೊಂದುವ ಸಮಯ ಲಭ್ಯವಿಲ್ಲ. ಬೇರೆ ದಿನಾಂಕ ಅಥವಾ ಸಮಯ ಪ್ರಯತ್ನಿಸಿ.", noAppointments: "ಹೊಂದುವ ಮುಂಬರುವ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್ ಇಲ್ಲ.", conflict: "ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್ ಅಥವಾ ಸಮಯ ಬದಲಾಗಿದೆ. ವಿನಂತಿಸಿದ ಬದಲಾವಣೆ ಆಗಿಲ್ಲ. ಲಭ್ಯ ಸಮಯವನ್ನು ಮತ್ತೆ ಕೇಳಿ.", stopped: "ವಿನಂತಿಸಿದ ಬದಲಾವಣೆಯನ್ನು ಕೈಬಿಡಲಾಗಿದೆ.", booked: "ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್ ಬುಕ್ ಮಾಡಲಾಗಿದೆ.", rescheduled: "ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್ ಸಮಯ ಬದಲಾಗಿದೆ.", cancelled: "ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್ ರದ್ದಾಗಿದೆ.", recap: "ವೈದ್ಯರು ಅನುಮೋದಿಸಿದ ಭೇಟಿಯ ಸೂಚನೆಗಳು ಇಲ್ಲಿವೆ.", noRecap: "ಹಂಚಿಕೊಂಡ ಭೇಟಿಯ ಸಾರಾಂಶ ಲಭ್ಯವಿಲ್ಲ.", help: "ಭೇಟಿಯ ಸೂಚನೆಗಳನ್ನು ಕೇಳಿ ಅಥವಾ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್ ಬುಕ್ ಮಾಡಿ, ಬದಲಿಸಿ ಅಥವಾ ರದ್ದುಮಾಡಿ." },
};

const exactDatePrompt = {
  "en-IN": "Which exact date do you mean? Enter the day, month, and year.",
  "hi-IN": "आपका मतलब किस तारीख़ से है? दिन, महीना और साल बताएँ।",
  "kn-IN": "ನೀವು ಯಾವ ದಿನಾಂಕವನ್ನು ಉದ್ದೇಶಿಸಿದ್ದೀರಿ? ದಿನ, ತಿಂಗಳು ಮತ್ತು ವರ್ಷ ತಿಳಿಸಿ.",
};

function recapPart(text: string, booking: boolean): RecapPart | undefined {
  if (/clinic (?:contact|number|phone)|contact details|क्लिनिक (?:का )?(?:संपर्क|नंबर)|ಕ್ಲಿನಿಕ್(?:ನ)? (?:ಸಂಪರ್ಕ|ಸಂಖ್ಯೆ)/iu.test(text)) return "contact";
  if (!booking && /follow[- ]?up date|(?:अगली मुलाक़?ात|[फ़फ]ॉलो.?अप).*तारीख़?|ಮುಂದಿನ ಭೇಟಿಯ? ದಿನಾಂಕ/iu.test(text)) return "follow-up";
  if (/instructions|recap|visit summary|what.*(?:doctor|clinician).*say|निर्देश|सारांश|ಸೂಚನೆ|ಸಾರಾಂಶ/iu.test(text)) return "full";
}

function presentAction(action: AppointmentAction, locale: Locale) {
  const slot = action.kind === "cancel" ? action.previous.slot : action.slot;
  const old = action.kind === "reschedule" ? `${slotLabel(action.previous.slot, locale)} → ` : "";
  const labels = {
    "en-IN": { book: "Book", reschedule: "Reschedule", cancel: "Cancel" },
    "hi-IN": { book: "बुक करें", reschedule: "समय बदलें", cancel: "रद्द करें" },
    "kn-IN": { book: "ಬುಕ್ ಮಾಡಿ", reschedule: "ಸಮಯ ಬದಲಿಸಿ", cancel: "ರದ್ದುಮಾಡಿ" },
  };
  return `${labels[locale][action.kind]}: ${old}${slotLabel(slot, locale)}`;
}

function propose(reply: ConversationReply, locale: Locale, plan: CarePlan, decisionId: string, revision: number) {
  const labels = messages[locale];
  if (plan.action) {
    reply.appointmentAction = plan.action.kind;
    const readbackText = presentAction(plan.action, locale);
    reply.replyText = `${labels.confirm}\n${readbackText}`;
    reply.pendingDecision = { decisionId, revision, readbackText, kind: "review" };
  } else {
    reply.careOptions = plan.slots?.map((slot) => ({ id: slot.id, label: slotLabel(slot, locale) }))
      ?? plan.appointments?.map(({ id, slot }) => ({ id, label: slotLabel(slot, locale) }));
    if (!reply.careOptions?.length) {
      reply.replyText = plan.slots ? labels.unavailable : labels.noAppointments;
      return;
    }
    reply.replyText = [plan.appointments ? labels.appointment : labels.choices,
      ...reply.careOptions.map(({ label }, index) => `${index + 1}. ${label}`)].join("\n");
    reply.pendingDecision = { decisionId, revision, readbackText: reply.replyText, kind: "care-choice" };
  }
}

async function nextPlan(plan: CarePlan, clinicianId: string, now = new Date()) {
  if (plan.intent.kind === "cancel" && plan.previous) {
    return { ...plan, action: { kind: "cancel", previous: plan.previous } } satisfies CarePlan;
  }
  const window = slotWindow(plan.intent, now);
  return { ...plan, slots: window ? await availableSlots(plan.previous?.slot.clinicianId ?? clinicianId, window.start, window.end) : [] };
}

export async function followUpExchange(turn: FollowUpTurn, latest?: Exchange, decision?: PracticeDecision, lastRecapId?: string): Promise<Exchange> {
  const scope = turn.careScope!;
  const requestId = decision?.requestId ?? turn.requestId;
  const text = decision?.decision === "edit" ? decision.reviewedText : turn.reviewedText;
  const reply: ConversationReply = { responseId: requestId, locale: turn.locale, replyText: messages[turn.locale].help, sourceRefs: [] };
  const labels = messages[turn.locale];
  const result: Exchange = {
    requestId, reply, reviewedText: decision ? (decision.decision === "edit" ? text : decision.spokenText) : text,
    generatedText: decision ? decision.generatedText : turn.generatedText,
  };
  const context = await patientVisit(scope, "booking");
  if (!context) {
    reply.replyText = labels.conflict;
    return result;
  }

  const pending = latest?.reply.pendingDecision;
  const plan = latest?.carePlan;
  if (decision?.decision === "confirm" && plan?.action) {
    const receipt = await commitAppointment(scope, requestId, plan.action);
    if (!receipt) {
      reply.appointmentConflict = true;
      reply.replyText = labels.conflict;
    }
    else {
      reply.appointmentResult = { reference: receipt.reference, kind: receipt.kind };
      reply.replyText = `${receipt.kind === "book" ? labels.booked : receipt.kind === "reschedule" ? labels.rescheduled : labels.cancelled} ${receipt.reference}`;
    }
  } else if (decision?.decision === "cancel") {
    reply.replyText = labels.stopped;
  } else if (decision?.decision === "choose" && plan && pending) {
    const previous = plan.appointments?.find(({ id }) => id === decision.optionId);
    const slot = plan.slots?.find(({ id }) => id === decision.optionId);
    if (previous) result.carePlan = await nextPlan({ intent: plan.intent, previous }, context.encounter.clinicianId);
    else if (slot && plan.intent.kind === "book" && plan.bookingEncounterId) {
      result.carePlan = { intent: plan.intent, action: { kind: "book", slot, encounterId: plan.bookingEncounterId } };
    }
    else if (slot && plan.intent.kind === "reschedule" && plan.previous) {
      result.carePlan = { intent: plan.intent, action: { kind: "reschedule", slot, previous: plan.previous } };
    }
    if (result.carePlan) propose(reply, turn.locale, result.carePlan, pending.decisionId, pending.revision + 1);
    else reply.replyText = labels.conflict;
  } else {
    const requestedIntent = appointmentIntent(text);
    const waitingForDate = plan?.intent.dateNeedsClarification ? plan.intent : undefined;
    const dateRequest = waitingForDate && !requestedIntent ? plan?.dateRequest : undefined;
    const clarifiedDate = dateRequest ? appointmentDate(text) : undefined;
    const intent = requestedIntent ?? (waitingForDate && clarifiedDate && validIsoDate(clarifiedDate)
      ? { ...waitingForDate, date: clarifiedDate, dateNeedsClarification: false } : waitingForDate);
    const part = recapPart(text, Boolean(intent));
    const actionText = dateRequest?.text ?? text;
    const wantsPrevious = /(?:last|previous) visit|पिछली मुलाक़?ात|पिछली बार|ಹಿಂದಿನ ಭೇಟಿ|ಕಳೆದ ಭೇಟಿ/iu.test(actionText);
    const previousVisit = wantsPrevious
      ? await collection("encounters").find({ patientId: scope.patientId, date: { $lt: context.encounter.date } })
        .sort({ date: -1, _id: 1 }).limit(1).next()
      : null;
    if (wantsPrevious && !previousVisit) {
      reply.replyText = labels.noRecap;
      return result;
    }
    if (part && !await patientVisit(scope, "records")) reply.replyText = labels.noRecap;
    else if (part) {
      const recap = previousVisit ? await sharedRecap(scope.patientId, previousVisit._id)
        : await sharedRecap(scope.patientId, scope.encounterId) ?? await sharedRecap(scope.patientId);
      reply.replyText = recap ? labels.recap : labels.noRecap;
      if (recap) reply.recap = { ...recap, part };
    }
    if (intent?.dateNeedsClarification) {
      result.carePlan = { intent, dateRequest: dateRequest ?? {
        text, appointmentId: turn.appointmentId, recapEncounterId: reply.recap?.encounterId,
      } };
      reply.replyText = exactDatePrompt[turn.locale];
    } else if (intent) {
      if (intent.kind === "book") {
        const refersToRecap = /same (?:doctor|clinician)|उसी (?:डॉक्टर|चिकित्सक)|ಅದೇ ವೈದ್ಯ/iu.test(actionText);
        const requestedRecapId = dateRequest?.recapEncounterId ?? (refersToRecap ? lastRecapId : undefined);
        const lastRecap = requestedRecapId && await patientVisit(scope, "records") ? await sharedRecap(scope.patientId, requestedRecapId) : undefined;
        const recapId = reply.recap?.encounterId ?? lastRecap?.encounterId;
        const relatedVisit = recapId && await collection("encounters").findOne({ _id: recapId, patientId: scope.patientId });
        const basis = previousVisit ?? (relatedVisit || context.encounter);
        result.carePlan = await nextPlan({ intent, bookingEncounterId: basis._id }, basis.clinicianId);
      }
      else {
        const appointmentId = dateRequest?.appointmentId ?? turn.appointmentId;
        const appointments = (await patientAppointments(scope.patientId))
          .filter(({ id, slot }) => (!appointmentId || id === appointmentId) &&
            (intent.kind !== "cancel" || !intent.date || clinicDate(new Date(slot.startsAt)) === intent.date));
        result.carePlan = appointments.length === 1
          ? await nextPlan({ intent, previous: appointments[0] }, context.encounter.clinicianId) : { intent, appointments };
      }
      propose(reply, turn.locale, result.carePlan, pending?.decisionId ?? requestId, (pending?.revision ?? 0) + 1);
    }
  }
  return result;
}
