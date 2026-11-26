import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { MongoClient } from "mongodb";

const password = process.env.DEMO_ACCOUNT_PASSWORD ?? "";

async function signIn(page: Page, account: string) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(`${account}@wisprbot.example`);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
}

test("reviews both speakers before translating, corrects one turn and preserves its history", async ({ page, baseURL }) => {
  await signIn(page, "anita");
  await page.getByRole("link", { name: "Consultation translation" }).click();
  await expect(page.getByRole("button", { name: "Patient push-to-talk" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Clinician push-to-talk" })).toBeVisible();
  await expect(page.getByText("Speaking turn: Clinician · Malayalam")).toBeVisible();
  const editor = page.getByLabel("Editable transcript");
  const translate = page.getByRole("button", { name: "Confirm and translate" });
  const review = page.getByRole("button", { name: "Review source before translating" });

  await editor.fill("എപ്പോഴാണ് തുടങ്ങിയത്? ഓർമ്മയുണ്ടോ?");
  await review.click();
  await expect(page.getByText("Waiting for source confirmation.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Replay translation" })).toHaveCount(0);
  await translate.click();
  await expect(page.getByText("ఇది ఎప్పుడు మొదలైంది? మీకు గుర్తుందా?").first()).toBeVisible();
  const sentence = page.getByRole("button", { name: "Replay sentence 2" });
  const playback = page.waitForResponse((request) => request.url().endsWith("/api/speech/playback"));
  await sentence.click();
  expect((await playback).request().postDataJSON()).toMatchObject({ sentence: 1 });
  await expect(page.getByText("Audio is unavailable. The reply text is still visible.")).toBeVisible();

  await page.getByLabel("Speaker for typed turn").selectOption("patient");
  await expect(page.getByText("Speaking turn: Patient · Telugu")).toBeVisible();
  await editor.fill("నిన్న మొదలైంది. నాకు ఖచ్చితంగా తెలియదు.");
  await review.click();
  await translate.click();
  const patientTurn = page.getByRole("region", { name: "Consultation turns" }).locator(":scope > ol > li").nth(1);
  await expect(patientTurn.getByText("ഇന്നലെ തുടങ്ങി. എനിക്ക് ഉറപ്പില്ല.").first()).toBeVisible();
  await patientTurn.getByRole("button", { name: "Correct this turn" }).click();
  await editor.fill("మొన్న మొదలైంది. నాకు ఖచ్చితంగా తెలియదు.");
  await review.click();
  await translate.click();
  await expect(patientTurn.getByText("മിനിഞ്ഞാന്ന് തുടങ്ങി. എനിക്ക് ഉറപ്പില്ല.").first()).toBeVisible();
  await expect(patientTurn.getByText("ഇന്നലെ തുടങ്ങി. എനിക്ക് ഉറപ്പില്ല.")).toBeHidden();
  await patientTurn.getByText("Turn history", { exact: true }).click();
  await expect(patientTurn.getByText("ഇന്നലെ തുടങ്ങി. എനിക്ക് ഉറപ്പില്ല.")).toBeVisible();

  await editor.fill("Please repeat.");
  await review.click();
  await page.getByRole("button", { name: "Staff take over" }).click();
  await expect(page.getByText("Staff took over this turn.", { exact: true }).first()).toBeVisible();
  const id = new URL(page.url()).searchParams.get("conversationId");
  const unauthorized = await page.request.post("/api/conversations", {
    headers: { Origin: baseURL! },
    data: { surface: "consultation", locale: "en-IN", patientId: "ravi", encounterId: "ravi-current" },
  });
  expect(unauthorized.status()).toBe(404);
  expect((await page.request.get(`/api/conversations/${id}`)).status()).toBe(200);
});

test("resolves an ambiguous report and clears the reference when staff switch patients", async ({ page, baseURL }) => {
  const databaseName = process.env.MONGODB_DB ?? "";
  if (!databaseName.startsWith("wisprbot_demo")) throw new Error("Use a dedicated demo database for browser tests.");
  const mongo = new MongoClient(process.env.MONGODB_URI ?? "");
  const assignments = mongo.db(databaseName).collection<{ _id: string; staffId: string; encounterId: string; active: boolean }>("staffAssignments");
  const temporaryIds = ["asha-current", "asha-prior"].map((encounterId) => `phase3-test/leela/${encounterId}`);
  try {
    await Promise.all(["asha-current", "asha-prior"].map((encounterId, index) => assignments.updateOne(
      { _id: temporaryIds[index] }, { $set: { staffId: "clinician-leela", encounterId, active: true } }, { upsert: true },
    )));
    await signIn(page, "leela");
    await page.goto("/clinician?patientId=asha&encounterId=asha-current");
    await page.getByRole("link", { name: "Search patient records by voice" }).click();
    const editor = page.getByLabel("Editable transcript");
    await editor.fill("Open the report from the last visit");
    await page.getByRole("button", { name: "Search records" }).click();
    await expect(page.getByRole("button", { name: "1. Laboratory report A" })).toBeVisible();
    await expect(page.getByRole("button", { name: "2. Laboratory report B" })).toBeVisible();
    const searchId = new URL(page.url()).searchParams.get("conversationId");
    const searchUrl = `/api/conversations/${searchId}`;
    const { pendingDecision } = await (await page.request.get(searchUrl)).json();
    const forged = await page.request.post(`${searchUrl}/decisions`, {
      headers: { Origin: baseURL! },
      data: { requestId: randomUUID(), decision: "select", decisionId: pendingDecision.decisionId,
        revision: pendingDecision.revision, sourceId: "ravi-lab" },
    });
    expect(forged.status()).toBe(409);
    await editor.fill("second");
    await page.getByRole("button", { name: "Send spoken or typed decision" }).click();
    const selected = page.getByRole("link", { name: "Laboratory report B" });
    await expect(selected).toBeVisible();
    await editor.fill("show the last one again");
    await page.getByRole("button", { name: "Search records" }).click();
    await expect(selected).toHaveAttribute("href", "/documents/asha-lab-b");
    await selected.click();
    await expect(page.getByRole("heading", { name: "Laboratory report B" })).toBeVisible();
    await page.goto("/clinician?patientId=ravi&encounterId=ravi-current");
    await page.getByRole("link", { name: "Search patient records by voice" }).click();
    await editor.fill("show the last one again");
    await page.getByRole("button", { name: "Search records" }).click();
    await expect(page.getByRole("link", { name: "Laboratory report B" })).toHaveCount(0);
    await editor.fill("report dated 24 November 2026");
    await page.getByRole("button", { name: "Search records" }).click();
    await expect(page.getByRole("link", { name: "Routine review report" })).toBeVisible();
    await assignments.deleteOne({ _id: temporaryIds[1] });
    const restored = await (await page.request.get(searchUrl)).json();
    expect(restored.exchanges.every(({ reply }: { reply: { sourceRefs: unknown[] } }) => !reply.sourceRefs.length)).toBe(true);
  } finally {
    await assignments.deleteMany({ _id: { $in: temporaryIds } });
    await mongo.close();
  }
});
