export interface RecordedMedication {
  name: string;
  instructions: string;
  dailyTime?: string;
}

export interface MedicationReminder {
  _id: string;
  patientId: string;
  encounterId: string;
  sourceId: string;
  medication: string;
  dailyTime: string;
  startsOn: string;
  createdAt: Date;
}

export interface CareTeamQuestion {
  _id: string;
  patientId: string;
  encounterId: string;
  actorId: string;
  text: string;
  sourceIds: string[];
  createdAt: Date;
  acknowledgement?: { actorId: string; date: Date };
}

export interface RecordGuard {
  id: string;
  fingerprint: string;
}

export type RecordPlan =
  | { kind: "document"; choices: string[]; query: string }
  | { kind: "medicine"; choices: string[] }
  | { kind: "instructions"; medication: string; sourceId: string; dailyTime: string }
  | { kind: "reminder"; medication: string; sourceId: string; dailyTime: string; startsOn: string }
  | { kind: "question"; question: string; sourceIds: string[] };
