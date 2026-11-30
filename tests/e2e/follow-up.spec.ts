import { randomUUID } from "node:crypto";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { MongoClient } from "mongodb";

const password = process.env.DEMO_ACCOUNT_PASSWORD ?? "";

async function signIn(page: Page, account: string) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(`${account}@wisprbot.example`);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
}

test("shares the latest recap and commits appointment changes only after confirmation", async ({ page, browser, baseURL }) => {
  const clinician = await browser.newPage({ baseURL });
  const competitor = await browser.newPage({ baseURL });
  const dbName = process.env.MONGODB_DB ?? "";
  if (!dbName.startsWith("wisprbot_demo")) throw new Error("Use a dedicated demo database.");
  const mongo = new MongoClient(process.env.MONGODB_URI ?? "");
  const encounters = mongo.db(dbName).collection<{ _id: string; patientId: string; clinicianId: string; date: Date; reason: string }>("encounters");
  const competitorVisit = `ravi-phase4-${randomUUID()}`;
  const headers = { Origin: baseURL! };
  const post = (request: APIRequestContext, url: string, data: object) => request.post(url, { headers, data });
  test.setTimeout(60_000);
  try {
    await signIn(clinician, "dev");
    await clinician.goto("/recap/asha-current");
    await clinician.getByLabel("Clinician-approved instructions").fill(`Contact Demo Clinic to arrange a follow-up. Demo ${randomUUID().slice(0, 8)}.`);
    await clinician.getByLabel("Follow-up date").fill("2026-11-27");
    await clinician.getByLabel("Clinic contact").fill("Demo Clinic reception");
    await clinician.getByRole("button", { name: "Save recap draft" }).click();
    await expect(clinician.getByLabel("Patient recap in Hindi")).toHaveValue("अगली मुलाक़ात के लिए डेमो क्लिनिक से संपर्क करें।");
    const priorApproval = clinician.getByRole("button", { name: /Approve and share revision/ });
    const initialRevision = Number((await priorApproval.textContent())?.match(/\d+/u)?.[0]);
    const reviewedSummary = "अगली मुलाक़ात के लिए डेमो क्लिनिक के रिसेप्शन से संपर्क करें।";
    await clinician.getByLabel("Patient recap in Hindi").fill(reviewedSummary);
    await expect(priorApproval).toBeDisabled();
    await clinician.getByRole("button", { name: "Save recap draft" }).click();
    const currentApproval = clinician.getByRole("button", { name: `Approve and share revision ${initialRevision + 1}` });
    await expect(currentApproval).toBeEnabled();
    const recapApi = "/api/recaps/asha-current";
    expect((await post(clinician.request, recapApi, {
      action: "share", requestId: randomUUID(), revision: initialRevision,
    })).status()).toBe(409);
    await currentApproval.click();
    await expect(clinician.getByText("Recap shared with the patient.")).toBeVisible();

    await signIn(page, "asha");
    const ambiguous = await post(page.request, "/api/conversations", {
      surface: "follow-up", locale: "hi-IN", patientId: "asha", encounterId: "asha-current",
    });
    const clarifiedApi = `/api/conversations/${(await ambiguous.json()).conversationId}/turns`;
    const askForDate = await post(page.request, clarifiedApi, {
      requestId: randomUUID(), locale: "hi-IN", reviewedText: "कल दोपहर अपॉइंटमेंट बुक करें।",
    });
    const question = await askForDate.json();
    expect(question.replyText).toContain("दिन, महीना और साल बताएँ।");
    expect(question.careOptions).toBeUndefined();
    const slot = await mongo.db(dbName).collection("slots").findOne({ clinicianId: "clinician-dev", appointmentId: null });
    const date = new Intl.DateTimeFormat("hi-IN-u-nu-deva", { timeZone: "Asia/Kolkata", dateStyle: "long" }).format(slot!.startsAt);
    const suppliedDate = await post(page.request, clarifiedApi, { requestId: randomUUID(), locale: "hi-IN", reviewedText: date });
    expect((await suppliedDate.json()).careOptions).toHaveLength(2);
    await page.getByRole("link", { name: "View recap and appointments" }).click();
    const editor = page.getByLabel("Editable transcript");
    await editor.fill("Read my visit instructions and book a follow-up with the same doctor next Friday afternoon.");
    await page.getByRole("button", { name: "Send request" }).click();
    await expect(page.getByText(reviewedSummary, { exact: false })).toBeVisible();
    await expect(page.getByRole("link", { name: /Source visit/ })).toHaveAttribute("href", "/patient?encounterId=asha-current");
    const followUpPlayback = page.waitForResponse((response) => response.url().endsWith("/api/speech/playback"));
    await page.getByRole("button", { name: "Play follow-up date" }).click();
    expect((await followUpPlayback).request().postDataJSON()).toMatchObject({ recapPart: "follow-up" });
    await expect(page.getByText("Audio is unavailable. The reply text is still visible.")).toBeVisible();

    const api = `/api/conversations/${new URL(page.url()).searchParams.get("conversationId")}`;
    const snapshot = async (request = page.request, url = api) => (await request.get(url)).json();
    async function turn(request: APIRequestContext, url: string, reviewedText: string, extra: object = {}) {
      const response = await post(request, `${url}/turns`, { requestId: randomUUID(), reviewedText, locale: "en-IN", ...extra });
      expect(response.ok()).toBe(true);
      return response.json();
    }
    async function choose(request: APIRequestContext, url: string, optionId: string) {
      const { pendingDecision } = await snapshot(request, url);
      const response = await post(request, `${url}/decisions`, { ...pendingDecision, requestId: randomUUID(), decision: "choose", optionId });
      expect(response.ok()).toBe(true);
      return response.json();
    }
    async function confirm(request: APIRequestContext, url: string) {
      const { pendingDecision } = await snapshot(request, url);
      const payload = { ...pendingDecision, requestId: randomUUID(), reviewedText: "yes", locale: "en-IN" };
      return { payload, result: await (await post(request, `${url}/turns`, payload)).json() };
    }

    const originalReply = (await snapshot()).exchanges.at(-1).reply;
    const options = originalReply.careOptions;
    expect(options).toHaveLength(2);
    const primarySlot = options[0].id;
    const alternateSlot = options[1].id;
    await page.getByRole("button", { name: /^1\./u }).click();
    const finalConfirmation = page.getByRole("button", { name: /Confirm (booking|reschedule|cancellation)/ });
    await expect(finalConfirmation).toBeVisible();
    const booked = await confirm(page.request, api);
    const reference = booked.result.appointmentResult.reference;
    const duplicate = await (await post(page.request, `${api}/turns`, booked.payload)).json();
    expect(duplicate.appointmentResult.reference).toBe(reference);
    expect((await snapshot()).appointments).toMatchObject([{ id: reference, slot: { id: primarySlot } }]);
    const portal = await page.context().newPage();
    try {
      await portal.goto("/patient");
      const appointment = portal.getByRole("heading", { name: "Next appointment" }).locator("..");
      await expect(appointment.getByText("Dr. Dev Kumar · Demo Clinic")).toBeVisible();
      await expect(appointment.locator("time")).toContainText("IST");
      await appointment.getByRole("link", { name: "Manage appointment" }).click();
      await expect(portal).toHaveURL(/#upcoming-appointments$/u);
      await expect(portal.getByRole("button", { name: "Cancel appointment" })).toBeVisible();
    } finally {
      await portal.close();
    }
    await clinician.goto("/clinician");
    await expect(clinician.getByText("Demo Clinic · Booked", { exact: true })).toHaveCount(2);

    await turn(page.request, api, "Reschedule my appointment next Friday afternoon");
    await choose(page.request, api, alternateSlot);
    await encounters.insertOne({ _id: competitorVisit, patientId: "ravi", clinicianId: "clinician-dev", date: new Date(), reason: "Temporary test visit" });
    await signIn(competitor, "ravi");
    const created = await post(competitor.request, "/api/conversations", {
      surface: "follow-up", patientId: "ravi", encounterId: competitorVisit, locale: "en-IN",
    });
    const otherApi = `/api/conversations/${(await created.json()).conversationId}`;
    const raceOptions = await turn(competitor.request, otherApi, "Book next Friday afternoon");
    expect(raceOptions.careOptions.map(({ id }: { id: string }) => id)).toEqual([alternateSlot]);
    await choose(competitor.request, otherApi, alternateSlot);
    const competingBooking = await confirm(competitor.request, otherApi);
    const collision = await confirm(page.request, api);
    expect(collision.result.appointmentResult).toBeUndefined();
    expect(collision.result.replyText).toContain("No change was made");
    expect((await snapshot()).appointments).toMatchObject([{ id: reference, slot: { id: primarySlot } }]);

    await turn(competitor.request, otherApi, "Cancel my appointment", { appointmentId: competingBooking.result.appointmentResult.reference });
    expect((await confirm(competitor.request, otherApi)).result.appointmentResult.kind).toBe("cancel");
    await turn(page.request, api, "Reschedule my appointment next Friday afternoon");
    await choose(page.request, api, alternateSlot);
    expect((await confirm(page.request, api)).result.appointmentResult).toEqual({ kind: "reschedule", reference });
    expect((await snapshot()).appointments).toMatchObject([{ id: reference, slot: { id: alternateSlot } }]);
    await turn(page.request, api, "Cancel my appointment");
    expect((await confirm(page.request, api)).result.appointmentResult).toEqual({ kind: "cancel", reference });
    expect((await snapshot()).appointments).toHaveLength(0);
    await clinician.reload();
    await expect(clinician.getByText("Demo Clinic · Booked", { exact: true })).toHaveCount(1);
    await clinician.goto("/recap/asha-current");
    await clinician.getByLabel("Clinic contact").fill("Updated demo clinic contact");
    await clinician.getByRole("button", { name: "Save recap draft" }).click();
    await expect(clinician.getByRole("button", { name: /Approve and share revision/ })).toBeEnabled();
    const withdrawn = await post(page.request, "/api/speech/playback", {
      conversationId: new URL(page.url()).searchParams.get("conversationId"),
      responseId: originalReply.responseId, recapPart: "full",
    });
    expect(withdrawn.status()).toBe(404);
  } finally {
    await encounters.deleteOne({ _id: competitorVisit });
    await mongo.close();
    await clinician.close();
    await competitor.close();
  }
});
