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

const uncertainty = /don['’]?t (know|remember)|do not (know|remember)|not sure|unsure|unknown|can['’]?t recall|पता नहीं|याद नहीं|निश्चित नहीं|खಚಿತವಿಲ್ಲ|ಗೊತ್ತಿಲ್ಲ|ನೆನಪಿಲ್ಲ/iu;
const previous = /previous visit|last visit|prior visit|पिछली मुलाक़?ात|पिछली बार|ಹಿಂದಿನ ಭೇಟಿ|ಕಳೆದ ಭೇಟಿ/iu;
const priorReference = /^(?:that|it) (?:was|happened)|^वह|^वो|^ಅದು/iu;
const timing = /\b(?:started|began|since|onset)\b|शुरू (?:हुआ|हुई|हुए)|आरंभ|ಆರಂಭ|ಶುರುವಾಯಿತು|ಶುರುವಾಗಿ/iu;
const relativeTime = /\b(?:yesterday|today|last night|the night before last|this morning|\d+ (?:days?|weeks?|hours?) ago)\b|कल|परसों|आज|ನಿನ್ನೆ|ಮೊನ್ನೆ|ಇಂದು/iu;

export function spokenCorrection(text: string): IntakeField | undefined {
  if (previous.test(text) && (priorReference.test(text) || !timing.test(text))) return "prior";
  if (timing.test(text) || relativeTime.test(text) || /^(?:i )?don['’]?t (?:know|remember)[.!?]?$/iu.test(text) || /^(?:मुझे )?(?:पता|याद) नहीं[.!?।]?$|^(?:ನನಗೆ )?(?:ನೆನಪಿಲ್ಲ|ಗೊತ್ತಿಲ್ಲ)[.!?]?$/u.test(text)) return "onset";
}

export function updateIntake(text: string, existing?: IntakeDraft, field?: IntakeField): IntakeDraft {
  const phrases = text.split(/(?<=[.!?।])\s+|(?<=।)(?=\S)|\n+/u).map((part) => part.trim()).filter(Boolean);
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
  "hi-IN": { reason: "मुलाक़ात का कारण", onset: "कब शुरू हुआ", details: "अन्य विवरण", prior: "पिछली मुलाक़ात का विवरण", uncertainty: "अनिश्चित विवरण", missing: "अभी स्पष्ट करना बाकी है", askReason: "आज की मुलाक़ात का क्या कारण है?", askOnset: "समस्या कब शुरू हुई? अगर याद नहीं है, तो बता दें।", sent: "आपके पुष्टि किए हुए विवरण देखभाल टीम को भेज दिए गए हैं।", cancelled: "चेक-इन रद्द हो गया।" },
  "kn-IN": { reason: "ಭೇಟಿಯ ಕಾರಣ", onset: "ಯಾವಾಗ ಪ್ರಾರಂಭವಾಯಿತು", details: "ಇತರ ವಿವರಗಳು", prior: "ಹಿಂದಿನ ಭೇಟಿಯ ವಿವರಗಳು", uncertainty: "ಖಚಿತವಿಲ್ಲದ ವಿವರಗಳು", missing: "ಇನ್ನೂ ಸ್ಪಷ್ಟಪಡಿಸಬೇಕಾದದ್ದು", askReason: "ಇಂದಿನ ಭೇಟಿಗೆ ಕಾರಣವೇನು?", askOnset: "ಸಮಸ್ಯೆ ಯಾವಾಗ ಪ್ರಾರಂಭವಾಯಿತು? ನೆನಪಿಲ್ಲದಿದ್ದರೆ ಹಾಗೆಯೇ ತಿಳಿಸಿ.", sent: "ನೀವು ದೃಢೀಕರಿಸಿದ ವಿವರಗಳನ್ನು ಆರೈಕೆ ತಂಡಕ್ಕೆ ಕಳುಹಿಸಲಾಗಿದೆ.", cancelled: "ಚೆಕ್-ಇನ್ ರದ್ದಾಗಿದೆ." },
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
