import { expect, test } from "@playwright/test";
import { randomUUID } from "node:crypto";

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
  const generated = "నాకు cough ఉంది. Fever గురించి తెలియదు.";
  const corrected = "నాకు cough నిన్న మొదలైంది. Fever గురించి తెలియదు.";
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
  await editor.fill("అవును");
  await page.getByRole("button", { name: "Send spoken or typed decision" }).click();
  await expect(page.getByText("అభ్యాస సమీక్ష నిర్ధారించబడింది.")).toBeVisible();
});
