import type { PatientVisitScope } from "./access";
import type { Locale } from "../data";

export interface RecapDraft {
  _id: string;
  patientId: string;
  revision: number;
  instructions: string;
  sourceLocale: Locale;
  summary: string;
  locale: Locale;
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
  locale: Locale;
  summary: string;
  followUpDate?: string;
  contact: string;
}

export type RecapPart = "full" | "follow-up" | "contact";

export type AppointmentIntent = {
  kind: AppointmentAction["kind"];
  date?: string;
  period?: "morning" | "afternoon" | "evening";
};

export type CarePlan = {
  intent: AppointmentIntent;
  bookingEncounterId?: string;
  appointments?: ExistingAppointment[];
  previous?: ExistingAppointment;
  slots?: SlotPreview[];
  action?: AppointmentAction;
};
