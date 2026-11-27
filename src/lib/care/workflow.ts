import { patientVisit } from "./access";
import { collection, type Locale } from "../data";
import type { ConversationReply, Exchange, Turn } from "../voice/contracts";
import type { PracticeDecision } from "../voice/graph";
import { availableSlots, commitAppointment, patientAppointments } from "./appointments";
import { appointmentIntent, slotLabel, slotWindow } from "./intent";
import { sharedRecap } from "./recaps";
import type { AppointmentAction, CarePlan, CareScope, RecapPart } from "./types";

export type FollowUpTurn = Turn & { generatedText?: string; careScope?: CareScope };

const messages = {
  "en-IN": { choices: "Choose an option by number.", appointment: "Which appointment do you mean?", confirm: "Confirm this appointment change.", unavailable: "No available slots match. Try another date or time.", noAppointments: "There are no matching upcoming appointments.", conflict: "This appointment or slot changed. No change was made. Ask again for current availability.", stopped: "The requested change was discarded.", booked: "Appointment booked.", rescheduled: "Appointment rescheduled.", cancelled: "Appointment cancelled.", recap: "Here are your clinician-approved visit instructions.", noRecap: "There is no shared visit recap available.", help: "Ask for visit instructions or to book, reschedule, or cancel an appointment." },
  "te-IN": { choices: "ఎంపిక సంఖ్యను చెప్పండి.", appointment: "మీరు ఏ అపాయింట్‌మెంట్ గురించి అడుగుతున్నారు?", confirm: "ఈ అపాయింట్‌మెంట్ మార్పును నిర్ధారించండి.", unavailable: "సరిపోయే సమయాలు లేవు. మరో తేదీ లేదా సమయం అడగండి.", noAppointments: "రాబోయే అపాయింట్‌మెంట్ ఏదీ దొరకలేదు.", conflict: "అపాయింట్‌మెంట్ లేదా సమయం మారింది. ఏ మార్పూ చేయలేదు. అందుబాటులో ఉన్న సమయాలను మళ్లీ అడగండి.", stopped: "అభ్యర్థించిన మార్పును విరమించాము.", booked: "అపాయింట్‌మెంట్ బుక్ అయింది.", rescheduled: "అపాయింట్‌మెంట్ సమయం మార్చాము.", cancelled: "అపాయింట్‌మెంట్ రద్దయింది.", recap: "వైద్యుడు ఆమోదించిన సూచనలు ఇవి.", noRecap: "పంచుకున్న సందర్శన సారాంశం అందుబాటులో లేదు.", help: "సందర్శన సూచనలు అడగండి లేదా అపాయింట్‌మెంట్ బుక్ చేయండి, మార్చండి లేదా రద్దు చేయండి." },
  "ml-IN": { choices: "ഒരു ഓപ്ഷന്റെ നമ്പർ പറയുക.", appointment: "ഏത് അപ്പോയിന്റ്മെന്റാണ് ഉദ്ദേശിച്ചത്?", confirm: "അപ്പോയിന്റ്മെന്റ് മാറ്റം സ്ഥിരീകരിക്കുക.", unavailable: "പൊരുത്തപ്പെടുന്ന സമയം ലഭ്യമല്ല. മറ്റൊരു തീയതിയോ സമയമോ ചോദിക്കുക.", noAppointments: "വരാനിരിക്കുന്ന അപ്പോയിന്റ്മെന്റ് കണ്ടെത്തിയില്ല.", conflict: "അപ്പോയിന്റ്മെന്റോ സമയമോ മാറി. മാറ്റം വരുത്തിയിട്ടില്ല. ലഭ്യമായ സമയം വീണ്ടും ചോദിക്കുക.", stopped: "ആവശ്യപ്പെട്ട മാറ്റം ഉപേക്ഷിച്ചു.", booked: "അപ്പോയിന്റ്മെന്റ് ബുക്ക് ചെയ്തു.", rescheduled: "അപ്പോയിന്റ്മെന്റ് സമയം മാറ്റി.", cancelled: "അപ്പോയിന്റ്മെന്റ് റദ്ദാക്കി.", recap: "ഡോക്ടർ അംഗീകരിച്ച സന്ദർശന നിർദ്ദേശങ്ങൾ ഇതാ.", noRecap: "പങ്കിട്ട സന്ദർശന സംഗ്രഹം ലഭ്യമല്ല.", help: "സന്ദർശന നിർദ്ദേശങ്ങൾ ചോദിക്കുക, അല്ലെങ്കിൽ അപ്പോയിന്റ്മെന്റ് ബുക്ക് ചെയ്യുക, മാറ്റുക, റദ്ദാക്കുക." },
};

function recapPart(text: string, booking: boolean): RecapPart | undefined {
  if (/clinic (?:contact|number|phone)|contact details|క్లినిక్ సంప్రదింపు|ക്ലിനിക് ബന്ധപ്പെടാൻ/iu.test(text)) return "contact";
  if (!booking && /follow[- ]?up date|తదుపరి.*తేదీ|തുടർ.*തീയതി/iu.test(text)) return "follow-up";
  if (/instructions|recap|visit summary|what.*(?:doctor|clinician).*say|సూచనలు|సారాంశం|നിർദ്ദേശ|സംഗ്രഹ/iu.test(text)) return "full";
}

function presentAction(action: AppointmentAction, locale: Locale) {
  const slot = action.kind === "cancel" ? action.previous.slot : action.slot;
  const old = action.kind === "reschedule" ? `${slotLabel(action.previous.slot, locale)} → ` : "";
  const labels = {
    "en-IN": { book: "Book", reschedule: "Reschedule", cancel: "Cancel" },
    "te-IN": { book: "బుక్ చేయండి", reschedule: "సమయం మార్చండి", cancel: "రద్దు చేయండి" },
    "ml-IN": { book: "ബുക്ക് ചെയ്യുക", reschedule: "സമയം മാറ്റുക", cancel: "റദ്ദാക്കുക" },
  };
  return `${labels[locale][action.kind]}: ${old}${slotLabel(slot, locale)}`;
}

function propose(reply: ConversationReply, plan: CarePlan, decisionId: string, revision: number) {
  const labels = messages[reply.locale];
  if (plan.action) {
    reply.appointmentAction = plan.action.kind;
    const readbackText = presentAction(plan.action, reply.locale);
    reply.replyText = `${labels.confirm}\n${readbackText}`;
    reply.pendingDecision = { decisionId, revision, readbackText, kind: "review" };
  } else {
    reply.careOptions = plan.slots?.map((slot) => ({ id: slot.id, label: slotLabel(slot, reply.locale) }))
      ?? plan.appointments?.map(({ id, slot }) => ({ id, label: slotLabel(slot, reply.locale) }));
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
    if (result.carePlan) propose(reply, result.carePlan, pending.decisionId, pending.revision + 1);
    else reply.replyText = labels.conflict;
  } else {
    const intent = appointmentIntent(text);
    const part = recapPart(text, Boolean(intent));
    const wantsPrevious = /(?:last|previous) visit|గత సందర్శన|കഴിഞ്ഞ സന്ദർശന/iu.test(text);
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
    if (intent) {
      if (intent.kind === "book") {
        const refersToRecap = /same (?:doctor|clinician)|అదే వైద్య|അതേ ഡോക്ട/iu.test(text);
        const lastRecap = refersToRecap && lastRecapId && await patientVisit(scope, "records") ? await sharedRecap(scope.patientId, lastRecapId) : undefined;
        const recapId = reply.recap?.encounterId ?? lastRecap?.encounterId;
        const relatedVisit = recapId && await collection("encounters").findOne({ _id: recapId, patientId: scope.patientId });
        const basis = previousVisit ?? (relatedVisit || context.encounter);
        result.carePlan = await nextPlan({ intent, bookingEncounterId: basis._id }, basis.clinicianId);
      }
      else {
        const appointments = (await patientAppointments(scope.patientId))
          .filter(({ id }) => !turn.appointmentId || id === turn.appointmentId);
        result.carePlan = appointments.length === 1
          ? await nextPlan({ intent, previous: appointments[0] }, context.encounter.clinicianId) : { intent, appointments };
      }
      propose(reply, result.carePlan, pending?.decisionId ?? requestId, (pending?.revision ?? 0) + 1);
    }
  }
  return result;
}
