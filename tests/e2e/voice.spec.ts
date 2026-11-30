import { expect, test } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { MongoClient } from "mongodb";
import type { Conversation } from "../../src/lib/data";

const password = process.env.DEMO_ACCOUNT_PASSWORD ?? "";

test.use({ launchOptions: { args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] } });

test("reviews a mixed-language transcript and resumes the same decision after a reload", async ({ page, browser, baseURL }) => {
  await page.goto("/login");
  await page.getByLabel("Email").fill("asha@wisprbot.example");
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.getByRole("link", { name: "Open voice practice" }).click();
  await page.getByRole("button", { name: "Start recording" }).click();
  await expect(page.getByText("Recording…")).toBeVisible();
  // Let the fake microphone produce an audio frame.
  await page.waitForTimeout(350);
  await page.getByRole("button", { name: "Stop recording" }).click();
  const editor = page.getByLabel("Editable transcript");
  const generated = "मुझे cough है। मुझे पता नहीं कि बुखार था या नहीं।";
  const corrected = "मुझे कल से cough है। मुझे पता नहीं कि बुखार था या नहीं।";
  await expect(editor).toHaveValue(generated);
  await editor.fill(corrected);
  await page.getByRole("button", { name: "Send reviewed text" }).click();
  await expect(page.getByText("Review 1")).toBeVisible();
  await page.reload();
  await expect(page.getByText("Review 1")).toBeVisible();
  await expect(page.getByText(corrected).first()).toBeVisible();
  await page.getByText("Generated transcript", { exact: true }).click();
  await expect(page.getByText(generated)).toBeVisible();

  await page.getByRole("button", { name: "Replay latest reply" }).click();
  await expect(page.getByText("Audio is unavailable. The reply text is still visible.")).toBeVisible();
  const id = new URL(page.url()).searchParams.get("conversationId");
  const historyResponse = await page.request.get(`/api/conversations/${id}`);
  const initial = (await historyResponse.json()).pendingDecision;
  const other = await browser.newContext({ baseURL });
  try {
    await other.request.post("/api/session", {
      data: { email: "ravi@wisprbot.example", password }, headers: { Origin: baseURL! },
    });
    expect((await other.request.get(`/api/conversations/${id}`)).status()).toBe(404);
    expect((await other.request.post("/api/speech/playback", {
      data: { conversationId: id, responseId: initial.decisionId }, headers: { Origin: baseURL! },
    })).status()).toBe(404);
  } finally {
    await other.close();
  }

  const stalePage = await page.context().newPage();
  await stalePage.setViewportSize({ width: 320, height: 760 });
  await stalePage.goto(page.url());
  const active = stalePage.getByRole("heading", { name: "Current review" });
  await expect(active).toBeVisible();
  const staleEditor = stalePage.getByLabel("Editable transcript");
  expect((await active.boundingBox())!.y).toBeLessThan((await staleEditor.boundingBox())!.y);
  await staleEditor.fill("Unsaved wording");
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await editor.fill(`${corrected} I am still unsure.`);
  await page.getByRole("button", { name: "Review revision" }).click();
  await expect(page.getByText("Review 2")).toBeVisible();
  const stale = await page.request.post(`/api/conversations/${id}/decisions`, {
    headers: { Origin: baseURL! },
    data: { requestId: randomUUID(), decision: "confirm", decisionId: initial.decisionId, revision: 1 },
  });
  expect(stale.status()).toBe(409);
  await stalePage.getByRole("button", { name: "Confirm", exact: true }).click();
  await expect(stalePage.getByRole("button", { name: "Confirm", exact: true })).toBeDisabled();
  await stalePage.getByRole("button", { name: "Refresh review" }).click();
  await expect(stalePage.getByText("Review 2")).toBeVisible();
  await expect(staleEditor).toHaveValue("Unsaved wording");
  await stalePage.close();
  await editor.fill("हाँ");
  await page.getByRole("button", { name: "Send spoken or typed decision" }).click();
  await expect(page.getByText("अभ्यास की समीक्षा की पुष्टि हो गई।")).toBeVisible();
});

test("preserves archived conversation wording and rejects changes to its pending review", async ({ page, baseURL }) => {
  const dbName = process.env.MONGODB_DB ?? "";
  if (!dbName.startsWith("wisprbot_demo")) throw new Error("Use a dedicated demo database.");
  const mongo = new MongoClient(process.env.MONGODB_URI ?? "");
  const conversations = mongo.db(dbName).collection<Conversation>("conversations");
  const headers = { Origin: baseURL! };
  const original = "నాకు దగ్గు ఉంది.";
  try {
    await page.request.post("/api/session", { headers, data: { email: "asha@wisprbot.example", password } });
    for (const locale of ["te-IN", "ml-IN"]) {
      const retired = await page.request.post("/api/conversations", { headers, data: { surface: "practice", locale } });
      expect(retired.status()).toBe(400);
    }
    const opened = await page.request.post("/api/conversations", { headers, data: { surface: "practice", locale: "hi-IN" } });
    const { conversationId } = await opened.json();
    const path = `/api/conversations/${conversationId}`;
    const turn = await page.request.post(`${path}/turns`, { headers, data: { requestId: randomUUID(), reviewedText: original, locale: "hi-IN" } });
    const { pendingDecision } = await turn.json();
    await conversations.updateOne({ _id: conversationId }, { $set: { locale: "te-IN" } });
    const history = await (await page.request.get(path)).json();
    expect(history).toMatchObject({ readOnly: true, locale: "te-IN", exchanges: [{ reviewedText: original }] });
    const decision = await page.request.post(`${path}/decisions`, { headers, data: {
      ...pendingDecision, requestId: randomUUID(), decision: "confirm",
    } });
    expect(decision.status()).toBe(409);
    await page.goto(`/voice?conversationId=${conversationId}`);
    await expect(page.getByText(original).first()).toBeVisible();
    await expect(page.getByLabel("Editable transcript")).toHaveCount(0);
    await page.getByRole("link", { name: "Start a new conversation" }).click();
    await expect(page.getByLabel("Speaking language")).toHaveValue("hi-IN");
  } finally {
    await mongo.close();
  }
});
