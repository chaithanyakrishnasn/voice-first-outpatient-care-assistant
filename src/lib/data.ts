import type { CareTeamQuestion, MedicationReminder, RecordedMedication } from "./records/types";
import type { AppointmentReceipt, RecapDraft } from "./care/types";
import type { IntakeDraft } from "./intake/draft";
import type { Locale, RecordedLocale } from "./locales";
import { MongoClient } from "mongodb";

export type { Locale } from "./locales";

export const roles = ["patient", "caregiver", "nurse", "clinician"] as const;
export type Role = typeof roles[number];

export interface Account {
  _id: string;
  email: string;
  name: string;
  role: Role;
  locale: RecordedLocale;
  passwordHash: string;
}

export type Actor = Pick<Account, "_id" | "name" | "role"> & { locale: Locale };
export interface Patient { _id: string; accountId: string; name: string; locale: RecordedLocale }
export interface Grant { _id: string; caregiverId: string; patientId: string; active: boolean; scopes: ("intake" | "booking" | "records")[] }
export interface Assignment { _id: string; staffId: string; encounterId: string; active: boolean }
export interface Encounter { _id: string; patientId: string; clinicianId: string; date: Date; reason: string }
export interface ClinicalDocument {
  _id: string;
  patientId: string;
  encounterId: string;
  date: Date;
  title: string;
  type: "report" | "prescription" | "allergy" | "visit-note";
  status: "available" | "pending";
  patientVisible: boolean;
  sections: { label: string; text: string }[];
  locale?: RecordedLocale;
  medications?: RecordedMedication[];
  superseded?: boolean;
}
export interface Slot { _id: string; clinicianId: string; startsAt: Date; endsAt: Date; location: string; appointmentId: string | null }
export interface Appointment { _id: string; patientId: string; slotId: string; status: "booked" | "cancelled"; version?: number }
export interface Session { _id: string; accountId: string; expiresAt: Date }

export interface Conversation {
  _id: string;
  threadId: string;
  surface?: "practice" | "intake" | "consultation" | "record-search" | "follow-up" | "personal-records";
  actorId: string;
  role: Role;
  patientId?: string;
  encounterId?: string;
  locale: RecordedLocale;
  lease?: { token: string; expiresAt: Date };
}
export interface Transcription {
  _id: string;
  conversationId: string;
  generatedText: string;
  expiresAt: Date;
}

export interface IntakeSubmission {
  _id: string;
  patientId: string;
  encounterId: string;
  actorId: string;
  reporter?: { name: string; role: "patient" | "caregiver" };
  locale: RecordedLocale;
  revision: number;
  submittedAt: Date;
  draft: IntakeDraft;
  transcript: { reviewedText: string; generatedText?: string }[];
  clinicalDraft: { revision: number; text: string };
  clinicalNote?: { revision: number; text: string; approvedBy: string; approvedAt: Date; requestId: string };
  draftRequestId?: string;
}

interface Collections {
  conversations: Conversation;
  intakeSubmissions: IntakeSubmission;
  transcriptions: Transcription;
  accounts: Account;
  patients: Patient;
  caregiverGrants: Grant;
  staffAssignments: Assignment;
  encounters: Encounter;
  documents: ClinicalDocument;
  slots: Slot;
  appointments: Appointment;
  appointmentActions: AppointmentReceipt;
  visitRecaps: RecapDraft;
  medicationReminders: MedicationReminder;
  careTeamQuestions: CareTeamQuestion;
  sessions: Session;
}

let client: MongoClient | undefined;

export function mongoClient() {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error("Set MONGODB_URI and MONGODB_DB before using WisprBot.");
  client ??= new MongoClient(uri, { serverSelectionTimeoutMS: 5000 });
  return client;
}

export function database() {
  const name = process.env.MONGODB_DB;
  if (!name) throw new Error("Set MONGODB_DB before using WisprBot.");
  return mongoClient().db(name);
}

export function collection<Name extends keyof Collections>(name: Name) {
  return database().collection<Collections[Name]>(name);
}

export async function closeDatabase() {
  await client?.close();
  client = undefined;
}

export function isStaff(actor: Pick<Actor, "role">) {
  return actor.role === "nurse" || actor.role === "clinician";
}
