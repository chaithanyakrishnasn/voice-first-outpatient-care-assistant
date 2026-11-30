import type { PatientVisitScope } from "./access";
import type { RecordedLocale } from "../locales";

export interface RecapDraft {
  _id: string;
  patientId: string;
  revision: number;
  instructions: string;
  sourceLocale: RecordedLocale;
  summary: string;
  locale: RecordedLocale;
  followUpDate?: string;
  contact: string;
  requestId: string;
  updatedBy: string;
  shared?: { requestId: string; actorId: string; date: Date };
}

export interface CareScope extends PatientVisitScope { conversationId: string }
export interface SlotPreview {
  id: string;
  clinicianId: string;
  clinician: string;
  startsAt: string;
  endsAt: string;
  location: string;
}

export interface ExistingAppointment { id: string; version: number; slot: SlotPreview }
export type AppointmentAction =
  | { kind: "book"; slot: SlotPreview; encounterId: string }
  | { kind: "reschedule"; slot: SlotPreview; previous: ExistingAppointment }
  | { kind: "cancel"; previous: ExistingAppointment };

export interface AppointmentReceipt {
  _id: string;
  patientId: string;
  kind: AppointmentAction["kind"];
  reference: string;
}

export interface RecapView {
  encounterId: string;
  encounterDate: string;
  revision: number;
  locale: RecordedLocale;
  summary: string;
  followUpDate?: string;
  contact: string;
}

export type RecapPart = "full" | "follow-up" | "contact";

export type AppointmentIntent = {
  kind: AppointmentAction["kind"];
  date?: string;
  dateNeedsClarification?: boolean;
  period?: "morning" | "afternoon" | "evening";
};

export type CarePlan = {
  intent: AppointmentIntent;
  dateRequest?: { text: string; appointmentId?: string; recapEncounterId?: string };
  bookingEncounterId?: string;
  appointments?: ExistingAppointment[];
  previous?: ExistingAppointment;
  slots?: SlotPreview[];
  action?: AppointmentAction;
};
