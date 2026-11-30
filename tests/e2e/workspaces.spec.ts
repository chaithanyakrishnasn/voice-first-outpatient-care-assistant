import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { MongoClient } from "mongodb";
import type { Account, Patient } from "../../src/lib/data";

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
  await expect(page.getByRole("heading", { name: "Welcome, Asha Rao" })).toBeVisible();
  const recentRecords = page.getByRole("region", { name: "Recent records" });
  await expect(recentRecords.getByRole("listitem")).toHaveCount(3);
  const pending = recentRecords.getByRole("link", { name: /Pending laboratory report/u });
  await expect(pending.getByText("Pending", { exact: true })).toBeVisible();
  await pending.click();
  await expect(page.getByRole("heading", { name: "Pending laboratory report" })).toBeVisible();
  await page.goto("/patient");
  await page.getByRole("link", { name: "Browse all records" }).click();
  await page.getByRole("combobox", { name: "Visit", exact: true }).selectOption("asha-prior");
  await page.getByRole("link", { name: "Laboratory report A" }).click();
  await expect(page.getByText("Fictional sample report A.")).toBeVisible();
  expect((await page.request.get("/api/documents/ravi-lab")).status()).toBe(404);
  expect((await page.request.get("/api/documents/asha-allergy")).status()).toBe(404);
  expect((await page.request.get("/api/workspaces/patient?patientId=ravi")).status()).toBe(404);
  expect((await page.request.get("/api/workspaces/nurse")).status()).toBe(404);
  expect((await page.goto("/patient?encounterId=ravi-current"))?.status()).toBe(404);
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

test("selects an older visit and reflows with localized dates and keyboard controls", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 760 });
  await signIn(page, "asha");
  await expect(page.getByRole("heading", { name: "Follow-up consultation" })).toBeVisible();
  const olderVisit = page.getByRole("link", { name: /Previous consultation/u });
  await expect(olderVisit).toBeHidden();
  await page.getByText("Other visits", { exact: true }).click();
  await olderVisit.click();
  const visit = page.getByRole("region", { name: "Previous consultation" });
  await expect(visit.getByText("Selected visit")).toBeVisible();
  await expect(page.getByRole("link", { name: "Back to most recent visit" })).toBeVisible();
  await expect(visit.locator("time")).toHaveText("18 Nov 2026");
  await expect(page.getByRole("link", { name: /Pending laboratory report/u })).toBeVisible();
  const checkIn = visit.getByRole("link", { name: "Check in", exact: true });
  await expect(checkIn).toBeVisible();
  await expect(checkIn).toHaveAttribute("href", /encounterId=asha-prior/u);
  await checkIn.focus();
  await page.keyboard.press("Tab");
  const recap = visit.getByRole("link", { name: "View recap and appointments" });
  await expect(recap).toBeFocused();
  await expect(recap).toHaveCSS("outline-style", "solid");

  const language = page.getByRole("combobox");
  for (const [locale, greeting, careUpdates] of [
    ["en-IN", "Welcome, Asha Rao", "Care updates"],
    ["hi-IN", "स्वागत है, Asha Rao", "देखभाल से जुड़ी जानकारी"],
    ["kn-IN", "ಸ್ವಾಗತ, Asha Rao", "ಆರೈಕೆ ಮಾಹಿತಿ"],
  ]) {
    await language.selectOption(locale);
    await expect(page.locator("html")).toHaveAttribute("lang", locale);
    await expect(page.getByRole("heading", { name: greeting })).toBeVisible();
    await expect(page.getByRole("heading", { name: careUpdates })).toBeVisible();
    const localizedDate = new Intl.DateTimeFormat(locale, {
      timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric",
    }).format(new Date("2026-11-18T04:30:00Z"));
    await expect(visit.locator("time")).toHaveText(localizedDate);
    for (const width of [320, 390, 768, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    }
  }
  await visit.getByRole("link", { name: "ಇತ್ತೀಚಿನ ಭೇಟಿಗೆ ಹಿಂತಿರುಗಿ" }).click();
  await expect(page.getByRole("heading", { name: "Follow-up consultation" })).toBeVisible();
  await page.goto("/voice?surface=intake&patientId=asha&encounterId=asha-current");
  await expect(page.locator("html")).toHaveAttribute("lang", "kn-IN");
  await expect(page.getByRole("heading", { name: "ಭೇಟಿಯ ಚೆಕ್-ಇನ್" })).toBeVisible();
  await expect(page.getByLabel("ಮಾತನಾಡುವ ಭಾಷೆ")).toHaveValue("hi-IN");
});

test("shows compact empty states for a new patient", async ({ page }) => {
  const dbName = process.env.MONGODB_DB ?? "";
  if (!dbName.startsWith("wisprbot_demo")) throw new Error("Use a dedicated demo database.");
  const mongo = new MongoClient(process.env.MONGODB_URI ?? "");
  const accounts = mongo.db(dbName).collection<Account>("accounts");
  const patients = mongo.db(dbName).collection<Patient>("patients");
  const id = `empty-${randomUUID()}`;
  try {
    const seededAccount = await accounts.findOne({ _id: "patient-asha" });
    if (!seededAccount) throw new Error("Seed the demo data before running this test.");
    await accounts.insertOne({ ...seededAccount, _id: id, name: "New Demo Patient", email: `${id}@wisprbot.example` });
    await patients.insertOne({ _id: id, accountId: id, name: "New Demo Patient", locale: "en-IN" });
    await signIn(page, id);
    await expect(page.getByRole("heading", { name: "Welcome, New Demo Patient" })).toBeVisible();
    for (const emptyState of [
      "No visits available.", "No records available.", "No upcoming appointments.",
      "No active reminders.", "No questions sent.", "No check-ins sent.",
    ]) {
      await expect(page.getByText(emptyState, { exact: true })).toBeVisible();
    }
    await expect(page.getByRole("link", { name: "Open voice practice" })).toBeVisible();
  } finally {
    await patients.deleteOne({ _id: id });
    await accounts.deleteOne({ _id: id });
    await mongo.close();
  }
});

test("switches language on sign-in and in each workspace", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto("/login");
  for (const [legacy, replacement] of [["te-IN", "hi-IN"], ["ml-IN", "kn-IN"]]) {
    await page.context().addCookies([{ name: "wisprbot_ui_locale", value: legacy, url: page.url() }]);
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("lang", replacement);
  }
  await page.context().addCookies([{ name: "wisprbot_ui_locale", value: "en-IN", url: page.url() }]);
  await page.reload();
  const loginLanguage = page.getByLabel("Interface language", { exact: true }).and(page.locator("summary"));
  await expect(page.getByText("Interface language", { exact: true })).toHaveCount(0);
  await loginLanguage.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "Indian English", pressed: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(loginLanguage).toBeFocused();
  await expect(page.getByRole("button", { name: "Indian English" })).toBeHidden();
  await loginLanguage.click();
  await page.getByRole("button", { name: "हिन्दी" }).click();
  await expect(page.locator("html")).toHaveAttribute("lang", "hi-IN");
  await page.locator("summary").and(page.getByLabel("इंटरफ़ेस की भाषा", { exact: true })).click();
  await page.getByRole("button", { name: "Indian English" }).click();
  await expect(page.locator("html")).toHaveAttribute("lang", "en-IN");

  for (const [account, role] of [["asha", "patient"], ["meera", "caregiver"], ["anita", "nurse"], ["dev", "clinician"]]) {
    await signIn(page, account);
    await expect(page).toHaveURL(new RegExp(`/${role}$`));
    const header = page.getByRole("banner");
    const language = header.getByRole("combobox", { name: "Interface language" });
    const signOut = header.getByRole("button", { name: "Sign out" });
    await expect(language).toBeVisible();
    await expect(signOut).toBeVisible();
    await expect(header.getByText("Interface language", { exact: true })).toHaveCount(0);
    expect((await language.boundingBox())?.height).toBe((await signOut.boundingBox())?.height);
    await language.focus();
    await page.keyboard.press("Tab");
    await expect(header.getByLabel("Theme", { exact: true }).and(header.locator("summary"))).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(signOut).toBeFocused();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
    if (role === "clinician") {
      await language.selectOption("kn-IN");
      await expect(page.locator("html")).toHaveAttribute("lang", "kn-IN");
      const translatedLanguage = header.getByRole("combobox", { name: "ಇಂಟರ್‌ಫೇಸ್ ಭಾಷೆ" });
      const translatedSignOut = header.getByRole("button", { name: "ಸೈನ್ ಔಟ್ ಮಾಡಿ" });
      await expect(translatedSignOut).toBeVisible();
      expect((await translatedLanguage.boundingBox())?.height).toBe((await translatedSignOut.boundingBox())?.height);
      await translatedLanguage.selectOption("en-IN");
    }
    await signOut.click();
    await expect(page).toHaveURL(/\/login$/u);
  }
});
