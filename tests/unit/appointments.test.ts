import { describe, expect, it } from "vitest";
import { appointmentIntent, slotWindow, validIsoDate } from "../../src/lib/care/intent";

describe("appointment date windows", () => {
  it("resolves next Friday from the clinic’s date and keeps afternoons in IST", () => {
    const now = new Date("2026-11-26T20:30:00Z"); // Already Friday in Kolkata.
    const intent = appointmentIntent("Book next Friday afternoon", now);
    expect(intent).toEqual({ kind: "book", date: "2026-12-04", period: "afternoon" });
    expect(slotWindow(intent!, now)).toEqual({
      start: new Date("2026-12-04T06:30:00Z"), end: new Date("2026-12-04T11:30:00Z"),
    });
  });

  it("keeps invalid dates from becoming different calendar days", () => {
    expect(validIsoDate("2026-02-30")).toBe(false);
    expect(slotWindow({ kind: "reschedule", date: "2026-02-30" })).toBeNull();
  });
});
