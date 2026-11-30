import { closeDatabase, collection } from "../src/lib/data";
import { legacyLocaleReplacements, type RecordedLocale } from "../src/lib/locales";

async function migrateLocales() {
  if (!process.env.MONGODB_DB?.startsWith("wisprbot_demo")) {
    throw new Error("Select a dedicated wisprbot_demo database.");
  }

  for (const [from, to] of Object.entries(legacyLocaleReplacements)) {
    const [accounts, patients] = await Promise.all([
      collection("accounts").updateMany({ locale: from as RecordedLocale }, { $set: { locale: to } }),
      collection("patients").updateMany({ locale: from as RecordedLocale }, { $set: { locale: to } }),
    ]);
    console.log(`${from} → ${to}: ${accounts.modifiedCount} account and ${patients.modifiedCount} patient preferences updated.`);
  }
}

migrateLocales().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Locale migration failed.");
  process.exitCode = 1;
}).finally(closeDatabase);
