import { expect, test, type Page } from "@playwright/test";

const password = process.env.DEMO_ACCOUNT_PASSWORD ?? "";
if (!password) throw new Error("Set DEMO_ACCOUNT_PASSWORD to the password used to seed the test database.");

async function signIn(page: Page, account: string) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(`${account}@wisprbot.example`);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
}

test("patient can read their own documents and cannot open another patient's data", async ({ page, request }) => {
  expect((await request.get("/api/documents/asha-lab-a")).status()).toBe(401);
  await signIn(page, "asha");
  await expect(page.getByRole("heading", { name: "Patient portal" })).toBeVisible();
  await page.getByRole("link", { name: "Laboratory report A" }).click();
  await expect(page.getByText("Fictional sample report A.")).toBeVisible();
  expect((await page.request.get("/api/documents/ravi-lab")).status()).toBe(404);
  expect((await page.request.get("/api/documents/asha-allergy")).status()).toBe(404);
  expect((await page.request.get("/api/workspaces/patient?patientId=ravi")).status()).toBe(404);
  expect((await page.request.get("/api/workspaces/nurse")).status()).toBe(404);
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  expect((await page.request.get("/api/documents/asha-lab-a")).status()).toBe(401);
});

test("caregiver sees only granted patients and patient-visible records", async ({ page }) => {
  await signIn(page, "meera");
  await expect(page.getByRole("heading", { name: "Caregiver workspace" })).toBeVisible();
  await page.getByRole("link", { name: "Asha Rao" }).click();
  await expect(page.getByRole("heading", { name: "Records for Asha Rao" })).toBeVisible();
  expect((await page.request.get("/api/documents/asha-lab-a")).status()).toBe(200);
  expect((await page.request.get("/api/documents/ravi-lab")).status()).toBe(404);
});

test("nurse opens an assigned encounter and cannot read an unassigned one", async ({ page }) => {
  await signIn(page, "anita");
  await expect(page.getByRole("heading", { name: "Nurse workspace" })).toBeVisible();
  await page.getByRole("listitem").filter({ hasText: "Previous consultation" }).getByRole("link", { name: "Asha Rao" }).click();
  await expect(page.getByRole("link", { name: "Staff allergy record" })).toBeVisible();
  expect((await page.request.get("/api/workspaces/nurse?encounterId=ravi-current")).status()).toBe(404);
  expect((await page.request.get("/api/documents/ravi-lab")).status()).toBe(404);
});

test("clinician sees their schedule and encounter assignments", async ({ page }) => {
  await signIn(page, "dev");
  await expect(page.getByRole("heading", { name: "Clinician workspace" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Schedule" })).toBeVisible();
  await expect(page.getByText("Demo Clinic · Booked")).toBeVisible();
  expect((await page.request.get("/api/documents/asha-allergy")).status()).toBe(200);
  expect((await page.request.get("/api/documents/ravi-lab")).status()).toBe(404);
});
