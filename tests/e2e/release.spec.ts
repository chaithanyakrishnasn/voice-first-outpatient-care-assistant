import { randomUUID } from "node:crypto";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { MongoClient } from "mongodb";
import type { Account, Encounter, Slot } from "../../src/lib/data";

const password = process.env.DEMO_ACCOUNT_PASSWORD ?? "";

async function signIn(page: Page, account: string) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(`${account}@wisprbot.example`);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
}

async function send(page: Page, text: string, action: string) {
  await page.getByLabel("Editable transcript").fill(text);
  await page.getByRole("button", { name: action, exact: true }).click();
}

async function record(page: Page) {
  await page.getByRole("button", { name: "Start recording" }).click();
  await expect(page.getByText("Recording…")).toBeVisible();
  // Wait for the fake capture stream to produce an encoded audio frame.
  await page.waitForTimeout(350);
  await page.getByRole("button", { name: "Stop recording" }).click();
}

test.use({ launchOptions: { args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] } });

test("rehearses intake, briefing with record lookup, and recap with booking", { tag: "@demo" }, async ({ page, browser, baseURL }) => {
  test.setTimeout(60_000);
  const textOnly = process.env.WISPRBOT_DEMO_TEXT === "1";
  const nurse = await browser.newPage({ baseURL });
  const clinician = await browser.newPage({ baseURL });
  try {
    await signIn(page, "asha");
    await page.getByRole("link", { name: "Check in", exact: true }).click();
    const editor = page.getByLabel("Editable transcript");
    const opening = "मुझे cough है। मुझे पता नहीं कि बुखार था या नहीं।";
    if (textOnly) {
      await expect(page.getByText("In-app recording is unavailable.", { exact: false })).toBeVisible();
      await editor.fill(opening);
    } else {
      await record(page);
      await expect(editor).toHaveValue(opening);
    }
    await page.getByRole("button", { name: "Send reviewed text" }).click();
    await expect(page.getByText(/समस्या कब शुरू हुई/u)).toBeVisible();
    await send(page, "I don't remember.", "Send answer");
    await expect(page.getByText("Review 2")).toBeVisible();
    await send(page, "It started the night before last.", "Send spoken or typed decision");
    await expect(page.getByText("Review 3")).toBeVisible();
    await page.getByRole("button", { name: "Confirm and send" }).click();
    await expect(page.getByText(/आपके पुष्टि किए हुए विवरण/u).first()).toBeVisible();

    await signIn(nurse, "anita");
    await nurse.getByRole("listitem").filter({ hasText: "Follow-up consultation" })
      .getByRole("link", { name: "Open nurse handoff" }).click();
    const intake = nurse.locator("article").first();
    await expect(intake.locator("dl").getByText("It started the night before last.")).toBeVisible();
    await expect(intake.getByRole("heading", { name: "Original-language transcript" })).toBeVisible();
    await expect(intake.getByText("मुझे cough है। मुझे पता नहीं कि बुखार था या नहीं।").first()).toBeVisible();

    await signIn(clinician, "dev");
    await clinician.getByRole("link", { name: "Search patient records by voice" }).click();
    await send(clinician, "Open the report from the last visit", "Search records");
    await expect(clinician.getByRole("button", { name: "1. Laboratory report A" })).toBeVisible();
    await clinician.getByRole("button", { name: "2. Laboratory report B" }).click();
    await clinician.getByRole("link", { name: "Laboratory report B" }).click();
    await expect(clinician.getByRole("heading", { name: "Laboratory report B" })).toBeVisible();
    await clinician.goto("/handoff/asha-current");
    await expect(clinician.getByRole("region", { name: "Prior records" }).getByRole("link", { name: "Staff allergy record" })).toBeVisible();
    await clinician.getByRole("link", { name: "Prepare visit recap" }).click();
    await clinician.getByLabel("Clinician-approved instructions").fill("Contact Demo Clinic for a follow-up visit.");
    const recap = "अगली मुलाक़ात के लिए डेमो क्लिनिक से संपर्क करें।";
    await clinician.getByLabel("Patient recap in Hindi").fill(recap);
    await clinician.getByLabel("Clinic contact").fill("Demo Clinic reception");
    await clinician.getByRole("button", { name: "Save recap draft" }).click();
    await clinician.getByRole("button", { name: /Approve and share revision/ }).click();
    await expect(clinician.getByText("Recap shared with the patient.")).toBeVisible();

    await page.goto("/patient");
    await page.getByRole("link", { name: "View recap and appointments" }).click();
    await page.getByLabel("Speaking language").selectOption("en-IN");
    await send(page, "Read my visit instructions and book a follow-up with the same doctor next Friday afternoon.", "Send request");
    await expect(page.getByText(recap, { exact: false })).toBeVisible();
    await page.getByRole("button", { name: "Play full recap" }).click();
    await expect(page.getByText("Audio is unavailable. The reply text is still visible.")).toBeVisible();
    await page.getByRole("button", { name: /^1\./u }).click();
    await expect(page.getByRole("button", { name: /Confirm (booking|reschedule|cancellation)/ })).toBeVisible();
    await expect(page.getByText(/Confirm this appointment change.*IST.*Dr\. Dev Kumar.*Demo Clinic/su)).toBeVisible();
    if (textOnly) await editor.fill("yes");
    else {
      await record(page);
      await expect(editor).toHaveValue("yes");
    }
    await page.getByRole("button", { name: "Send spoken or typed decision" }).click();
    await expect(page.getByText(/Appointment booked\. WB-/u)).toBeVisible();
    await clinician.goto("/clinician");
    await expect(clinician.getByText("Demo Clinic · Booked", { exact: true })).toHaveCount(2);

    // Leave the demo slot available for the next clean rehearsal.
    await page.getByRole("button", { name: "Cancel appointment", exact: true }).click();
    await page.getByRole("button", { name: /Confirm (booking|reschedule|cancellation)/ }).click();
    await expect(page.getByText(/Appointment cancelled\. WB-/u)).toBeVisible();
  } finally {
    await nurse.close();
    await clinician.close();
  }
});

test("keeps typed input usable after microphone denial and a provider timeout", async ({ page }) => {
  await page.addInitScript(() => {
    const capture = navigator.mediaDevices?.getUserMedia.bind(navigator.mediaDevices);
    if (!capture) return;
    let calls = 0;
    navigator.mediaDevices.getUserMedia = (constraints) => {
      if (calls++ === 0) return Promise.reject(new DOMException("Fixture denied microphone", "NotAllowedError"));
      return capture(constraints);
    };
  });
  await signIn(page, "asha");
  await page.getByRole("link", { name: "Open voice practice" }).click();
  await page.getByRole("button", { name: "Start recording" }).click();
  await expect(page.getByText("Microphone access is unavailable. Type or dictate into the transcript field.")).toBeVisible();
  await page.getByLabel("Speaking language").selectOption("kn-IN");
  const editor = page.getByLabel("Editable transcript");
  const text = "I don't know if I had a fever. No cough was reported.";
  await editor.fill(text);
  const response = page.waitForResponse((value) => value.url().endsWith("/api/speech/transcribe"));
  await record(page);
  expect((await response).status()).toBe(503);
  await expect(page.getByText("Transcription failed. Try recording again or use the transcript field.")).toBeVisible();
  await expect(editor).toHaveValue(text);
  await page.getByRole("button", { name: "Send reviewed text" }).click();
  await expect(page.getByText("Review 1")).toBeVisible();
  await expect(page.getByText(text, { exact: false }).first()).toBeVisible();
});

test("commits exactly one of two simultaneous confirmations against the same slot", async ({ page, browser, baseURL }) => {
  const mongo = new MongoClient(process.env.MONGODB_URI ?? "");
  const dbName = process.env.MONGODB_DB ?? "";
  if (!dbName.startsWith("wisprbot_demo")) throw new Error("Use a dedicated demo database.");
  const db = mongo.db(dbName);
  const other = await browser.newPage({ baseURL });
  const id = `race-${randomUUID()}`;
  const slots = db.collection<Slot>("slots");
  const encounters = db.collection<Encounter>("encounters");
  const accounts = db.collection<Account>("accounts");
  const headers = { Origin: baseURL! };
  const post = (request: APIRequestContext, path: string, data: object) => request.post(path, { headers, data });
  try {
    const clinician = await accounts.findOne({ _id: "clinician-dev" });
    if (!clinician) throw new Error("Seed the release database before testing.");
    await accounts.insertOne({ ...clinician, _id: id, email: `${id}@wisprbot.example` });
    await encounters.insertMany(["asha", "ravi"].map((patientId) => ({
      _id: `${id}-${patientId}`, patientId, clinicianId: id, reason: "Temporary race fixture", date: new Date(),
    })));
    const startsAt = new Date(Date.now() + 86_400_000);
    await slots.insertOne({ _id: id, clinicianId: id, location: "Race fixture clinic",
      startsAt, endsAt: new Date(+startsAt + 1_800_000), appointmentId: null });
    await Promise.all([signIn(page, "asha"), signIn(other, "ravi")]);

    async function prepare(request: APIRequestContext, patientId: string) {
      const opened = await post(request, "/api/conversations", { surface: "follow-up", patientId,
        encounterId: `${id}-${patientId}`, locale: "en-IN" });
      expect(opened.ok()).toBe(true);
      const path = `/api/conversations/${(await opened.json()).conversationId}`;
      const offered = await post(request, `${path}/turns`, {
        requestId: randomUUID(), reviewedText: "Book a follow-up appointment", locale: "en-IN",
      });
      const { pendingDecision: choice } = await offered.json();
      const selected = await post(request, `${path}/decisions`, {
        ...choice, requestId: randomUUID(), decision: "choose", optionId: id,
      });
      const { pendingDecision } = await selected.json();
      expect(pendingDecision.kind).toBe("review");
      return { path, pendingDecision };
    }
    const [first, second] = await Promise.all([prepare(page.request, "asha"), prepare(other.request, "ravi")]);
    const attempts = [[page.request, first], [other.request, second]] as const;
    const commits = await Promise.all(attempts.map(async ([request, attempt]) => {
      const response = await post(request, `${attempt.path}/decisions`, {
        ...attempt.pendingDecision, requestId: randomUUID(), decision: "confirm",
      });
      expect(response.ok()).toBe(true);
      return response.json();
    }));
    expect(commits.filter(({ appointmentResult }) => appointmentResult)).toHaveLength(1);
    expect(commits.find(({ appointmentResult }) => !appointmentResult).replyText).toContain("No change was made");
    const appointment = await db.collection("appointments").find({ slotId: id, status: "booked" }).toArray();
    expect(appointment).toHaveLength(1);
    expect((await slots.findOne({ _id: id }))?.appointmentId).toBe(appointment[0]._id);
  } finally {
    await db.collection("appointments").deleteMany({ slotId: id });
    await slots.deleteOne({ _id: id });
    await encounters.deleteMany({ clinicianId: id });
    await accounts.deleteOne({ _id: id });
    await mongo.close();
    await other.close();
  }
});
