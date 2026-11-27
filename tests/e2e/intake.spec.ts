import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { MongoClient } from "mongodb";
import type { IntakeSubmission } from "../../src/lib/data";

const password = process.env.DEMO_ACCOUNT_PASSWORD ?? "";

async function signIn(page: Page, account: string) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(`${account}@wisprbot.example`);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
}

test("hands off only the confirmed readback and approves the exact clinician revision", async ({ page, browser, baseURL }) => {
  const nurseContext = await browser.newContext({ baseURL });
  const clinicianContext = await browser.newContext({ baseURL });
  const dbName = process.env.MONGODB_DB ?? "";
  if (!dbName.startsWith("wisprbot_demo")) throw new Error("Use a dedicated demo database.");
  const mongo = new MongoClient(process.env.MONGODB_URI ?? "");
  let intakeId: string | undefined;
  try {
    const nurse = await nurseContext.newPage();
    const clinician = await clinicianContext.newPage();
    await signIn(page, "asha");
    await page.getByRole("link", { name: "Check in", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Visit check-in" })).toBeVisible();
    const editor = page.getByLabel("Editable transcript");
    const uncertainty = "I don't know if I had a fever.";
    await editor.fill(`నాకు cough ఉంది. ${uncertainty}`);
    await page.getByRole("button", { name: "Send reviewed text" }).click();
    await expect(page.getByText("ఈ సమస్య ఎప్పుడు మొదలైంది? గుర్తు లేకపోతే అలాగే చెప్పండి.")).toBeVisible();
    await editor.fill("I don't remember.");
    await page.getByRole("button", { name: "Send answer" }).click();
    await expect(page.getByText("Review 2")).toBeVisible();
    const conversationId = new URL(page.url()).searchParams.get("conversationId");
    const url = `/api/conversations/${conversationId}`;
    const initial = (await (await page.request.get(url)).json()).pendingDecision;

    await signIn(nurse, "anita");
    await nurse.getByRole("listitem").filter({ hasText: "Follow-up consultation" })
      .getByRole("link", { name: "Open nurse handoff" }).click();
    await expect(nurse.getByRole("heading", { name: "Confirmed patient intake" })).toBeVisible();
    const earlierIntakes = await nurse.locator("article").count();

    await editor.fill("It started the night before last.");
    await page.getByRole("button", { name: "Send spoken or typed decision" }).click();
    await expect(page.getByText("Review 3")).toBeVisible();
    const oldConfirmation = await page.request.post(`${url}/decisions`, {
      headers: { Origin: baseURL! },
      data: { requestId: randomUUID(), decisionId: initial.decisionId, revision: 2, decision: "confirm" },
    });
    expect(oldConfirmation.status()).toBe(409);
    await page.getByRole("button", { name: "Confirm and send" }).click();
    await expect(page.getByText("మీరు నిర్ధారించిన వివరాలను సంరక్షణ బృందానికి పంపాము.").first()).toBeVisible();
    const history = await (await page.request.get(url)).json();
    intakeId = history.exchanges.at(-1).reply.submittedIntakeId;

    await page.getByRole("link", { name: "Back to workspace" }).click();
    const visit = page.getByRole("region", { name: "Follow-up consultation" });
    await expect(visit.getByText("Check-in sent")).toBeVisible();
    await expect(visit.getByRole("link", { name: "Check in", exact: true })).toHaveCount(0);
    await expect(visit.getByRole("link", { name: "View recap and appointments" })).toBeVisible();
    await page.getByText("Check-in receipts", { exact: true }).click();
    await expect(page.locator("details[open]").getByText("Follow-up consultation", { exact: true })).toBeVisible();

    await nurse.reload();
    await expect(nurse.locator("article")).toHaveCount(earlierIntakes + 1);
    const currentIntake = nurse.locator("article").first();
    const summary = currentIntake.locator("dl");
    await expect(summary.getByText("It started the night before last.")).toBeVisible();
    await expect(summary.getByText(uncertainty).first()).toBeVisible();
    await expect(currentIntake.getByRole("heading", { name: "Original-language transcript" })).toBeVisible();
    expect((await nurse.goto("/handoff/ravi-current"))?.status()).toBe(404);

    await signIn(clinician, "dev");
    await clinician.getByRole("listitem").filter({ hasText: "Follow-up consultation" })
      .getByRole("link", { name: "Open clinician briefing" }).click();
    await expect(clinician.getByRole("link", { name: "Last visit" })).toBeVisible();
    await expect(clinician.getByRole("link", { name: "Staff allergy record" })).toHaveAttribute("href", "/documents/asha-allergy?fromEncounter=asha-current");
    await expect(clinician.getByRole("link", { name: "Laboratory report A" })).toBeVisible();
    await expect(clinician.getByRole("region", { name: "Prior records" }).getByRole("link", { name: "Recent prescription" })).toBeVisible();
    const clinicalIntake = clinician.locator("article").first();
    const note = clinicalIntake.getByLabel("Clinical note text");
    const corrected = `${await note.inputValue()}\nReviewed with patient.`;
    await note.fill(corrected);
    await expect(clinicalIntake.getByRole("button", { name: "Approve revision 1" })).toBeDisabled();
    await clinicalIntake.getByRole("button", { name: "Save draft revision" }).click();
    await expect(clinicalIntake.getByRole("button", { name: "Approve revision 2" })).toBeEnabled();
    const staleReview = await clinician.request.post(`/api/intakes/${intakeId}/review`, {
      headers: { Origin: baseURL! }, data: { requestId: randomUUID(), action: "approve", revision: 1 },
    });
    expect(staleReview.status()).toBe(409);
    await clinicalIntake.getByRole("button", { name: "Approve revision 2" }).click();
    await expect(clinicalIntake.getByRole("heading", { name: "Approved clinical note" })).toBeVisible();
    await clinician.reload();
    await expect(clinicalIntake.getByText("Reviewed with patient.", { exact: false })).toBeVisible();
  } finally {
    if (intakeId) await mongo.db(dbName).collection<IntakeSubmission>("intakeSubmissions").deleteOne({ _id: intakeId, actorId: "patient-asha" });
    await mongo.close();
    await nurseContext.close();
    await clinicianContext.close();
  }
});
