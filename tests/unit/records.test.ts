import { describe, expect, it } from "vitest";
import type { ClinicalDocument } from "../../src/lib/data";
import { firstReminderDay, medicationInstruction, reminderDue } from "../../src/lib/records/service";

function prescription(instructions: string, dailyTime?: string): ClinicalDocument {
  return {
    _id: instructions, patientId: "demo", encounterId: "visit", date: new Date("2026-11-25T00:00:00Z"),
    status: "available", title: "Prescription", type: "prescription", patientVisible: true, sections: [],
    medications: [{ name: "Demo medicine", instructions, dailyTime }],
  };
}

describe("prescription schedules", () => {
  it("requires a documented daily time and withholds conflicting or conditional schedules", () => {
    const clear = prescription("Fictional example instruction: daily at 08:00 IST.", "08:00");
    const conflict = prescription("Fictional example instruction: daily at 18:00 IST.", "18:00");
    expect(medicationInstruction([clear], "Demo medicine")?.dailyTime).toBe("08:00");
    expect(medicationInstruction([clear, conflict], "Demo medicine")).toMatchObject({ differs: true, dailyTime: undefined });
    expect(medicationInstruction([clear, { ...conflict, superseded: true }], "Demo medicine")?.dailyTime).toBe("08:00");
    expect(medicationInstruction([prescription("Daily at 08:00 and 18:00 IST.", "08:00")], "Demo medicine")?.dailyTime).toBeUndefined();
    expect(medicationInstruction([prescription("Daily at 08:00 if needed.", "08:00")], "Demo medicine")?.dailyTime).toBeUndefined();
  });

  it("makes reminders due at the confirmed time according to the clinic date", () => {
    const reminder = { startsOn: "2026-11-26", dailyTime: "08:00" };
    expect(reminderDue(reminder, new Date("2026-11-26T02:29:59Z")).due).toBe(false);
    expect(reminderDue(reminder, new Date("2026-11-26T02:30:00Z")).due).toBe(true);
    expect(firstReminderDay("08:00", new Date("2026-11-26T03:00:00Z"))).toBe("2026-11-27");
  });
});
