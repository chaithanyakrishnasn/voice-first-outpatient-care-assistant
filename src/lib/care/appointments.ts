import { createHash } from "node:crypto";
import { MongoServerError, type ClientSession } from "mongodb";
import { collection, mongoClient, type Slot } from "../data";
import { patientVisit } from "./access";
import type { AppointmentAction, AppointmentReceipt, CareScope, ExistingAppointment, SlotPreview } from "./types";

function slotPreview(slot: Slot, clinician: string): SlotPreview {
  return {
    id: slot._id, clinicianId: slot.clinicianId, clinician, startsAt: slot.startsAt.toISOString(),
    endsAt: slot.endsAt.toISOString(), location: slot.location,
  };
}

export async function availableSlots(clinicianId: string, start: Date, end?: Date) {
  const [slots, clinician] = await Promise.all([
    collection("slots").find({
      clinicianId, appointmentId: null, startsAt: { $gte: start, ...(end ? { $lt: end } : {}) },
    }).sort({ startsAt: 1, _id: 1 }).limit(12).toArray(),
    collection("accounts").findOne({ _id: clinicianId, role: "clinician" }),
  ]);
  return clinician ? slots.map((slot) => slotPreview(slot, clinician.name)) : [];
}

export async function patientAppointments(patientId: string): Promise<ExistingAppointment[]> {
  const appointments = await collection("appointments").find({ patientId, status: "booked" }).toArray();
  const slots = await collection("slots").find({
    _id: { $in: appointments.map(({ slotId }) => slotId) }, startsAt: { $gt: new Date() },
  }).sort({ startsAt: 1, _id: 1 }).toArray();
  const clinicians = await collection("accounts").find({ _id: { $in: slots.map(({ clinicianId }) => clinicianId) }, role: "clinician" }).toArray();
  return slots.flatMap((slot) => {
    const appointment = appointments.find(({ slotId, _id }) => slotId === slot._id && _id === slot.appointmentId);
    const clinician = clinicians.find(({ _id }) => _id === slot.clinicianId);
    return appointment && clinician
      ? [{ id: appointment._id, version: appointment.version ?? 0, slot: slotPreview(slot, clinician.name) }] : [];
  });
}

class SlotConflict extends Error {}

async function validateSlot(slot: SlotPreview, owner: string | null, session: ClientSession) {
  const now = new Date();
  const match = {
    _id: slot.id, clinicianId: slot.clinicianId, location: slot.location,
    startsAt: { $eq: new Date(slot.startsAt), $gt: now }, endsAt: new Date(slot.endsAt), appointmentId: owner,
  };
  const found = await collection("slots").findOne(match, { session });
  const clinician = await collection("accounts").findOne({ _id: slot.clinicianId, name: slot.clinician, role: "clinician" }, { session });
  if (!found || !clinician) throw new SlotConflict();
  return match;
}

export async function commitAppointment(scope: CareScope, requestId: string, action: AppointmentAction) {
  const receiptId = `${scope.actorId}/${scope.conversationId}/${requestId}`;
  try {
    return await mongoClient().withSession((session) => session.withTransaction(async () => {
      const access = await patientVisit(scope, "booking", session);
      if (!access) throw new SlotConflict();
      const { patient } = access;
      const receipts = collection("appointmentActions");
      const existing = await receipts.findOne({ _id: receiptId, patientId: patient._id }, { session });
      if (existing) return existing;
      const appointments = collection("appointments");
      const slots = collection("slots");

      const reference = action.kind === "book" ? `WB-${createHash("sha256").update(receiptId).digest("hex").slice(0, 24).toUpperCase()}` : action.previous.id;
      if (action.kind !== "book") {
        const previous = action.previous;
        const match = await validateSlot(previous.slot, previous.id, session);
        const appointment = await appointments.findOne({
          _id: previous.id, patientId: patient._id, slotId: previous.slot.id, status: "booked",
        }, { session });
        if (!appointment || (appointment.version ?? 0) !== previous.version) throw new SlotConflict();
        if (!(await slots.updateOne(match, { $set: { appointmentId: null } }, { session })).matchedCount) throw new SlotConflict();
      }
      if (action.kind !== "cancel") {
        const basis = action.kind === "book"
          ? await collection("encounters").findOne({ _id: action.encounterId, patientId: patient._id }, { session }) : null;
        const clinicianId = action.kind === "book" ? basis?.clinicianId : action.previous.slot.clinicianId;
        if (action.slot.clinicianId !== clinicianId || (action.kind === "reschedule" && action.slot.id === action.previous.slot.id)) {
          throw new SlotConflict();
        }
        const match = await validateSlot(action.slot, null, session);
        if (!(await slots.updateOne(match, { $set: { appointmentId: reference } }, { session })).matchedCount) throw new SlotConflict();
      }
      if (action.kind === "book") {
        await appointments.insertOne({ _id: reference, patientId: patient._id, slotId: action.slot.id, status: "booked", version: 1 }, { session });
      } else {
        const next = action.kind === "cancel" ? { status: "cancelled" as const } : { slotId: action.slot.id };
        await appointments.updateOne({ _id: reference, patientId: patient._id }, { $set: next, $inc: { version: 1 } }, { session });
      }
      const receipt: AppointmentReceipt = { _id: receiptId, patientId: patient._id, kind: action.kind, reference };
      await receipts.insertOne(receipt, { session });
      return receipt;
    }));
  } catch (error) {
    if (error instanceof SlotConflict || (error instanceof MongoServerError && error.code === 11000)) {
      if (!await patientVisit(scope, "booking")) return null;
      return collection("appointmentActions").findOne({ _id: receiptId, patientId: scope.patientId });
    }
    throw error;
  }
}
