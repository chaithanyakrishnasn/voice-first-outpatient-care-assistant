import type { Locale } from "../data";

export interface IntakeDraft {
  reason: string;
  onset?: string;
  details: string[];
  prior: string[];
  uncertainties: string[];
}

export const intakeFields = ["reason", "onset", "details", "prior"] as const;
export type IntakeField = typeof intakeFields[number];

const uncertainty = /don['’]?t (know|remember)|do not (know|remember)|not sure|unsure|unknown|can['’]?t recall|తెలియ(?:దు|లేదు)|గుర్తు లేదు|അറിയില്ല|ഓർമ്മയില്ല/iu;
const previous = /previous visit|last visit|prior visit|గత సందర్శన|మునుపటి సందర్శన|കഴിഞ്ഞ സന്ദർശന/iu;
const priorReference = /^(?:that|it) (?:was|happened)|^అది|^അത്/iu;
const timing = /\b(?:started|began|since|onset)\b|మొదలై|ప్రారంభమ|തുടങ്ങി/iu;
const relativeTime = /\b(?:yesterday|today|last night|the night before last|this morning|\d+ (?:days?|weeks?|hours?) ago)\b|నిన్న|మొన్న|ఈరోజు|ఇന്നലെ|ഇന്ന്/iu;

export function spokenCorrection(text: string): IntakeField | undefined {
  if (previous.test(text) && (priorReference.test(text) || !timing.test(text))) return "prior";
  if (timing.test(text) || relativeTime.test(text) || /^(?:i )?don['’]?t (?:know|remember)[.!?]?$/iu.test(text) || /^(?:నాకు )?గుర్తు లేదు[.!?]?$|^ഓർമ്മയില്ല[.!?]?$/u.test(text)) return "onset";
}

export function updateIntake(text: string, existing?: IntakeDraft, field?: IntakeField): IntakeDraft {
  const phrases = text.split(/(?<=[.!?।])\s+|\n+/u).map((part) => part.trim()).filter(Boolean);
  const draft: IntakeDraft = existing ? { ...existing } : {
    reason: "", details: [], prior: [], uncertainties: [],
  };
  if (field === "prior" || (field === "onset" && previous.test(text) && priorReference.test(text)) || (!field && !existing && previous.test(phrases[0]))) {
    // A reference correction can explicitly move the last reported onset out of this visit.
    const movedOnset = priorReference.test(text) && previous.test(text) ? existing?.onset : undefined;
    if (movedOnset) draft.onset = undefined;
    draft.prior = [...draft.prior, ...new Set([...(movedOnset ? [movedOnset] : []), ...phrases])];
  } else if (field === "reason") {
    draft.reason = text;
  } else if (field === "details") {
    draft.details = phrases;
  } else if (field === "onset" || existing) {
    draft.onset = phrases[0];
    draft.details = [...draft.details, ...phrases.slice(1)];
  } else {
    draft.reason = phrases[0];
    for (const phrase of phrases) {
      if (previous.test(phrase)) draft.prior = [...draft.prior, phrase];
      else if (!draft.onset && (timing.test(phrase) || relativeTime.test(phrase))) draft.onset = phrase;
      else if (phrase !== draft.reason) draft.details = [...draft.details, phrase];
    }
  }
  draft.uncertainties = [...new Set([draft.reason, draft.onset, ...draft.details].filter(
    (part): part is string => Boolean(part && uncertainty.test(part)),
  ))];
  return draft;
}

export const intakeCopy = {
  "en-IN": { reason: "Reason for visit", onset: "When it started", details: "Other details", prior: "Previous visit context", uncertainty: "Unclear details", missing: "Still to clarify", askReason: "What is the reason for today’s visit?", askOnset: "When did the concern start? It’s fine to say you don’t remember.", sent: "Your confirmed intake was sent to the care team.", cancelled: "Intake cancelled." },
  "te-IN": { reason: "సందర్శన కారణం", onset: "ఎప్పుడు మొదలైంది", details: "ఇతర వివరాలు", prior: "గత సందర్శన వివరాలు", uncertainty: "స్పష్టత లేని వివరాలు", missing: "ఇంకా స్పష్టత కావాలి", askReason: "ఈరోజు మీరు ఎందుకు వచ్చారు?", askOnset: "ఈ సమస్య ఎప్పుడు మొదలైంది? గుర్తు లేకపోతే అలాగే చెప్పండి.", sent: "మీరు నిర్ధారించిన వివరాలను సంరక్షణ బృందానికి పంపాము.", cancelled: "నమోదు రద్దు చేయబడింది." },
  "ml-IN": { reason: "സന്ദർശന കാരണം", onset: "തുടങ്ങിയ സമയം", details: "മറ്റ് വിവരങ്ങൾ", prior: "മുൻ സന്ദർശന വിവരം", uncertainty: "വ്യക്തതയില്ലാത്ത വിവരങ്ങൾ", missing: "ഇനിയും വ്യക്തമാക്കേണ്ടത്", askReason: "ഇന്നത്തെ സന്ദർശനത്തിന്റെ കാരണം എന്താണ്?", askOnset: "പ്രശ്നം എപ്പോഴാണ് തുടങ്ങിയത്? ഓർമ്മയില്ലെങ്കിൽ അങ്ങനെ പറയാം.", sent: "നിങ്ങൾ സ്ഥിരീകരിച്ച വിവരങ്ങൾ പരിചരണ സംഘത്തിന് അയച്ചു.", cancelled: "രജിസ്ട്രേഷൻ റദ്ദാക്കി." },
} satisfies Record<Locale, Record<string, string>>;

export function intakeSections(draft: IntakeDraft, locale: Locale) {
  const labels = intakeCopy[locale];
  return [
    { label: labels.reason, text: draft.reason || labels.missing },
    { label: labels.onset, text: draft.onset || labels.missing },
    ...draft.details.map((text) => ({ label: labels.details, text })),
    ...draft.prior.map((text) => ({ label: labels.prior, text })),
    ...draft.uncertainties.map((text) => ({ label: labels.uncertainty, text })),
  ];
}
