import { randomUUID } from "node:crypto";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { MongoClient } from "mongodb";
import type { CareTeamQuestion } from "../../src/lib/records/types";
import type { Account, Grant, Slot } from "../../src/lib/data";

const password = process.env.DEMO_ACCOUNT_PASSWORD ?? "";

async function signIn(page: Page, account: string) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(`${account}@wisprbot.example`);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
}

function testDatabase() {
  const name = process.env.MONGODB_DB ?? "";
  if (!name.startsWith("wisprbot_demo")) throw new Error("Use a dedicated demo database for browser tests.");
  const mongo = new MongoClient(process.env.MONGODB_URI ?? "");
  return { mongo, db: mongo.db(name) };
}

test("reads available records, flags pending reports and confirms prescription actions", async ({ page, browser, baseURL }) => {
  const nurse = await browser.newPage({ baseURL });
  const { mongo, db } = testDatabase();
  test.setTimeout(60_000);
  try {
    await signIn(page, "asha");
    await page.getByRole("link", { name: "Browse all records" }).click();
    await page.getByRole("combobox", { name: "Status", exact: true }).selectOption("pending");
    await expect(page.getByRole("link", { name: "Pending laboratory report" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Prior prescription" })).toHaveCount(0);
    await page.getByLabel("Speaking language").selectOption("en-IN");
    const editor = page.getByLabel("Editable transcript");
    async function ask(text: string) {
      await editor.fill(text);
      await page.getByRole("button", { name: "Send request" }).click();
    }
    await page.getByRole("button", { name: "This visit’s report" }).click();
    await expect(page.getByText("This report is pending.", { exact: false }).first()).toBeVisible();
    await ask("Read the follow-up section of the visit note from the last visit");
    await expect(page.getByText("Contact the demo clinic to arrange a follow-up visit.", { exact: false })).toBeVisible();
    const playback = page.waitForResponse((response) => response.url().endsWith("/api/speech/playback"));
    await page.getByRole("button", { name: "Replay latest reply" }).click();
    expect((await playback).status()).toBe(503);
    await ask("What does this mean?");
    await expect(page.getByRole("button", { name: "Send to care team" })).toBeVisible();
    await page.getByRole("button", { name: "Cancel", exact: true }).click();
    await expect(page.getByText("The request was discarded.", { exact: false })).toBeVisible();

    await page.getByRole("button", { name: "Latest prescription" }).click();
    await expect(page.getByText("Which medicine do you mean?", { exact: false })).toBeVisible();
    await page.getByRole("button", { name: "2. Demo medicine B" }).click();
    await expect(page.getByText("Fictional example instruction: daily at 08:00 IST.", { exact: false })).toBeVisible();
    await page.getByRole("button", { name: "Review reminder schedule" }).click();
    await expect(page.getByRole("button", { name: "Confirm reminder" })).toBeVisible();
    await page.getByRole("button", { name: "Confirm reminder" }).click();
    await expect(page.getByText("In-app reminder set for Demo medicine B.", { exact: false })).toBeVisible();

    await ask("Read my prescription for Demo medicine A");
    await expect(page.getByText("The active prescriptions disagree.", { exact: false })).toBeVisible();
    await expect(page.getByRole("button", { name: "Review reminder schedule" })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Recent prescription" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Prior prescription" })).toBeVisible();
    await page.getByRole("button", { name: "Edit", exact: true }).click();
    const uniqueQuestion = `Please clarify the recorded timing for Demo medicine A. Fixture ${randomUUID()}.`;
    await editor.fill(uniqueQuestion);
    await page.getByRole("button", { name: "Review revision" }).click();
    await expect(page.getByRole("button", { name: "Send to care team" })).toBeEnabled();
    await page.getByRole("button", { name: "Send to care team" }).click();
    await expect(page.getByText("Your question was sent to the care team.", { exact: false })).toBeVisible();

    await signIn(nurse, "anita");
    await nurse.goto("/handoff/asha-current");
    const item = nurse.getByRole("listitem").filter({ hasText: uniqueQuestion });
    await expect(item).toBeVisible();
    await expect(item.getByRole("link", { name: "Recent prescription" })).toHaveAttribute("href", "/documents/asha-rx-current");
    await expect(item.getByRole("link", { name: "Prior prescription" })).toHaveAttribute("href", "/documents/asha-rx-prior");

    await page.goto("/patient");
    await page.getByText("Questions for your care team", { exact: true }).click();
    const receipt = page.getByRole("listitem").filter({ hasText: uniqueQuestion });
    await expect(receipt.getByText("Sent", { exact: true })).toBeVisible();

    const acknowledgement = nurse.waitForResponse((response) => response.url().endsWith("/api/questions/asha-current"));
    await item.getByRole("button", { name: "Acknowledge" }).click();
    const result = await acknowledgement;
    expect(result.status()).toBe(200);
    await expect(item.getByText("Acknowledged by the care team")).toBeVisible();
    const question = await db.collection<CareTeamQuestion>("careTeamQuestions").findOne({ text: uniqueQuestion });
    expect(question?.acknowledgement?.actorId).toBe("nurse-anita");
    const body = { questionId: question?._id };
    const options = { headers: { Origin: baseURL! }, data: body };
    expect((await page.request.post("/api/questions/asha-current", options)).status()).toBe(404);
    expect((await nurse.request.post("/api/questions/ravi-current", options)).status()).toBe(404);
    const retry = await nurse.request.post("/api/questions/asha-current", options);
    expect(await retry.json()).toEqual({ acknowledgedAt: question?.acknowledgement?.date.toISOString() });
    await page.reload();
    await page.getByText("Questions for your care team", { exact: true }).click();
    await expect(receipt.getByText("Acknowledged by the care team")).toBeVisible();

    await db.collection("medicationReminders").updateOne({ patientId: "asha", medication: "Demo medicine B" }, { $set: { startsOn: "2020-01-01" } });
    await page.goto("/patient");
    const reminder = page.getByRole("listitem").filter({ hasText: "Demo medicine B" });
    const isDue = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "numeric", hourCycle: "h23" }).format(new Date())) >= 8;
    await expect(reminder.getByText(isDue ? /Due today/u : /Next reminder/u)).toBeVisible();
    await expect(reminder.getByRole("link", { name: "Source prescription" })).toHaveAttribute("href", "/documents/asha-rx-current");
  } finally {
    await nurse.close();
    await mongo.close();
  }
});

test("attributes caregiver intake and rechecks independent grant scopes on pending actions", async ({ page, browser, baseURL }) => {
  const { mongo, db } = testDatabase();
  const clinician = await browser.newPage({ baseURL });
  const accounts = db.collection<Account>("accounts");
  const grants = db.collection<Grant>("caregiverGrants");
  const slots = db.collection<Slot>("slots");
  const actorId = `delegated-${randomUUID()}`;
  const slotId = `${actorId}-slot`;
  const caregiverName = `Delegated Demo Caregiver ${actorId.slice(-8)}`;
  const source = await accounts.findOne({ _id: "caregiver-meera" });
  if (!source) throw new Error("Seed the demo data before running this test.");
  const allScopes: Grant["scopes"] = ["intake", "booking", "records"];
  const headers = { Origin: baseURL! };
  const post = (request: APIRequestContext, url: string, data: object) => request.post(url, { headers, data });
  test.setTimeout(60_000);
  try {
    await accounts.insertOne({ ...source, _id: actorId, email: `${actorId}@wisprbot.example`, name: caregiverName });
    await grants.insertOne({ _id: actorId, caregiverId: actorId, patientId: "ravi", active: true, scopes: allScopes });
    const startsAt = new Date(Date.now() + 86_400_000);
    await slots.insertOne({ _id: slotId, clinicianId: "clinician-leela", location: "Delegated Demo Clinic",
      startsAt, endsAt: new Date(+startsAt + 1_800_000), appointmentId: null });
    await signIn(page, actorId);
    await page.getByRole("link", { name: "Ravi Sen", exact: true }).click();
    await page.getByRole("link", { name: "Check in for routine review" }).click();
    await expect(page.getByText(`Acting for Ravi Sen · Caregiver ${caregiverName}`)).toBeVisible();
    await page.getByLabel("Editable transcript").fill("I noticed a cough. It started yesterday.");
    await page.getByRole("button", { name: "Send reviewed text" }).click();
    await expect(page.getByRole("button", { name: "Confirm and send" })).toBeVisible();
    const intakeUrl = `/api/conversations/${new URL(page.url()).searchParams.get("conversationId")}`;
    const { pendingDecision } = await (await page.request.get(intakeUrl)).json();
    const confirmIntake = { ...pendingDecision, decision: "confirm", requestId: randomUUID() };
    await grants.updateOne({ _id: actorId }, { $pull: { scopes: "intake" } });
    expect((await post(page.request, `${intakeUrl}/decisions`, confirmIntake)).status()).toBe(404);
    expect((await page.request.get(intakeUrl)).status()).toBe(404);
    await grants.updateOne({ _id: actorId }, { $set: { scopes: allScopes } });
    expect((await post(page.request, `${intakeUrl}/decisions`, confirmIntake)).ok()).toBe(true);

    await signIn(clinician, "leela");
    await clinician.goto("/handoff/ravi-current");
    const observation = clinician.locator("article").filter({ hasText: `Reported by ${caregiverName} · Caregiver` });
    await expect(observation.getByRole("heading", { name: "Caregiver observations" })).toBeVisible();

    async function conversation(surface: string) {
      const opened = await post(page.request, "/api/conversations", { surface, patientId: "ravi", encounterId: "ravi-current", locale: "en-IN" });
      expect(opened.ok()).toBe(true);
      return `/api/conversations/${(await opened.json()).conversationId}`;
    }
    async function turn(url: string, reviewedText: string) {
      const result = await post(page.request, `${url}/turns`, { reviewedText, requestId: randomUUID(), locale: "en-IN" });
      expect(result.ok()).toBe(true);
      return result.json();
    }
    const records = await conversation("personal-records");
    expect((await turn(records, "Show this visit report")).openedSourceId).toBe("ravi-lab");
    await grants.updateOne({ _id: actorId }, { $pull: { scopes: "records" } });
    expect((await page.request.get(records)).status()).toBe(404);
    expect((await page.request.get("/api/documents/ravi-lab")).status()).toBe(404);

    const booking = await conversation("follow-up");
    const options = await turn(booking, "Book an appointment");
    const selection = await post(page.request, `${booking}/decisions`, {
      ...options.pendingDecision, decision: "choose", optionId: slotId, requestId: randomUUID(),
    });
    expect(selection.ok()).toBe(true);
    const { pendingDecision: bookingDecision } = await selection.json();
    const confirm = { ...bookingDecision, decision: "confirm", requestId: randomUUID() };
    await grants.updateOne({ _id: actorId }, { $pull: { scopes: "booking" } });
    expect((await post(page.request, `${booking}/decisions`, confirm)).status()).toBe(404);
    expect((await slots.findOne({ _id: slotId }))?.appointmentId).toBeNull();
    await grants.updateOne({ _id: actorId }, { $set: { scopes: ["booking"] } });
    expect((await (await post(page.request, `${booking}/decisions`, confirm)).json()).appointmentResult.kind).toBe("book");
  } finally {
    await db.collection("intakeSubmissions").deleteMany({ actorId });
    await db.collection("appointments").deleteMany({ slotId });
    await slots.deleteOne({ _id: slotId });
    await grants.deleteOne({ _id: actorId });
    await accounts.deleteOne({ _id: actorId });
    await mongo.close();
    await clinician.close();
  }
});
