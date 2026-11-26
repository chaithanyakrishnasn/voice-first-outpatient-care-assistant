import { describe, expect, it } from "vitest";
import { spokenCorrection, updateIntake } from "../../src/lib/intake/draft";

describe("patient-reported intake", () => {
  it("retains uncertainty while replacing the current onset", () => {
    const opening = updateIntake("నాకు cough ఉంది. I don't know if I had a fever.");
    expect(opening.onset).toBeUndefined();
    const answer = updateIntake("I don't remember.", opening, "onset");
    expect(answer.uncertainties).toEqual(["I don't remember.", "I don't know if I had a fever."]);
    const corrected = updateIntake("It started the night before last.", answer, "onset");
    expect(corrected.onset).toBe("It started the night before last.");
    expect(corrected.uncertainties).toEqual(["I don't know if I had a fever."]);
  });

  it("moves an explicitly corrected onset to prior context and preserves unrelated details", () => {
    const opening = updateIntake("Cough. It started yesterday. No fever.");
    const correction = "That was my previous visit.";
    expect(spokenCorrection(correction)).toBe("prior");
    const updated = updateIntake(correction, opening, "prior");
    expect(updated.onset).toBeUndefined();
    expect(updated.prior).toEqual(["It started yesterday.", correction]);
    expect(updated.details).toEqual(["No fever."]);
    expect(spokenCorrection("I don't know if I had a fever.")).toBeUndefined();
  });
});
