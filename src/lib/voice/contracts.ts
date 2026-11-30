import type { RecordGuard, RecordPlan } from "../records/types";
import type { AppointmentReceipt, CarePlan, RecapPart, RecapView } from "../care/types";
import { z } from "zod";
import { intakeFields, type IntakeDraft } from "../intake/draft";
import { supportedLocales, type Locale, type RecordedLocale } from "../locales";

export const localeSchema = z.enum(supportedLocales);
export const speakerSchema = z.enum(["patient", "clinician"]);
export type Speaker = z.infer<typeof speakerSchema>;
export const idSchema = z.uuid();
export const reviewedTextSchema = z.string().trim().min(1).max(1500);
const scopeId = z.string().trim().min(1).max(100);
const revisionSchema = z.number().int().positive();

export const conversationSchema = z.object({
  surface: z.enum(["practice", "intake", "consultation", "record-search", "follow-up", "personal-records"]),
  locale: localeSchema,
  patientId: scopeId.optional(),
  encounterId: scopeId.optional(),
});

export const turnSchema = z.object({
  requestId: idSchema,
  reviewedText: reviewedTextSchema,
  locale: localeSchema,
  transcriptionId: idSchema.optional(),
  decisionId: idSchema.optional(),
  revision: revisionSchema.optional(),
  targetLocale: localeSchema.optional(),
  speaker: speakerSchema.optional(),
  correctsResponseId: idSchema.optional(),
  appointmentId: scopeId.optional(),
}).refine((turn) => Boolean(turn.decisionId) === Boolean(turn.revision));

const decisionFields = { requestId: idSchema, decisionId: idSchema, revision: revisionSchema };
export const decisionSchema = z.discriminatedUnion("decision", [
  z.object({ ...decisionFields, decision: z.literal("confirm") }),
  z.object({ ...decisionFields, decision: z.literal("cancel") }),
  z.object({ ...decisionFields, decision: z.literal("select"), sourceId: scopeId }),
  z.object({ ...decisionFields, decision: z.literal("choose"), optionId: scopeId }),
  z.object({ ...decisionFields, decision: z.literal("edit"), reviewedText: reviewedTextSchema, transcriptionId: idSchema.optional(), field: z.enum(intakeFields).optional() }),
]);

export type Turn = z.infer<typeof turnSchema>;
export type Decision = z.infer<typeof decisionSchema>;

export interface SourceReference {
  id: string;
  title: string;
  date: string;
  type: string;
  status: "available" | "pending";
}

export interface ConsultationTurn<Language extends RecordedLocale = Locale> {
  speaker: Speaker;
  turnId: string;
  revision: number;
  originalText: string;
  sourceLocale: Language;
  targetLocale: Language;
  status: "review" | "translated" | "unclear" | "cancelled";
}

export interface ConversationReply<Language extends RecordedLocale = Locale> {
  responseId: string;
  replyText: string;
  locale: RecordedLocale;
  sourceRefs: SourceReference[];
  openedSourceId?: string;
  recap?: RecapView & { part: RecapPart };
  careOptions?: { id: string; label: string }[];
  recordGuards?: RecordGuard[];
  canSetReminder?: boolean;
  recordAction?: "reminder" | "question";
  appointmentAction?: AppointmentReceipt["kind"];
  appointmentConflict?: true;
  appointmentResult?: Omit<AppointmentReceipt, "_id" | "patientId">;
  consultation?: ConsultationTurn<Language>;
  submittedIntakeId?: string;
  intakeCancelled?: true;
  clarificationChoices?: { label: string; decision: "edit" | "cancel" }[];
  pendingDecision?: {
    decisionId: string;
    revision: number;
    readbackText: string;
    kind: "review" | "clarification" | "record-choice" | "care-choice";
  };
}

export interface Exchange<Language extends RecordedLocale = Locale> {
  requestId: string;
  reviewedText?: string;
  generatedText?: string;
  extractedText?: string;
  intake?: IntakeDraft;
  carePlan?: CarePlan;
  recordPlan?: RecordPlan;
  intakePrompt?: "reason" | "onset";
  reply: ConversationReply<Language>;
}

export type RecordedExchange = Exchange<RecordedLocale>;

export const maxAudioSeconds = 30;
export const maxWavBytes = 44 + maxAudioSeconds * 16_000 * 2;
