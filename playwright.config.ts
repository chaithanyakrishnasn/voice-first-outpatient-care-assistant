import { defineConfig } from "@playwright/test";

const origin = "http://127.0.0.1:3100";
const textOnly = process.env.WISPRBOT_DEMO_TEXT === "1";

export default defineConfig({
  testDir: "./tests/e2e",
  // The demo stories and regression suite share a seeded database.
  workers: 1,
  use: {
    baseURL: origin,
    storageState: { cookies: [{
      name: "wisprbot_ui_locale", value: "en-IN", domain: "127.0.0.1", path: "/", expires: -1,
      httpOnly: false, secure: false, sameSite: "Lax",
    }], origins: [] },
  },
  webServer: {
    command: `npm run ${process.env.WISPRBOT_E2E_PRODUCTION === "1" ? "start" : "dev"} -- --hostname 127.0.0.1 --port 3100`,
    url: `${origin}/login`,
    env: {
      APP_ORIGIN: origin,
      NODE_OPTIONS: [process.env.NODE_OPTIONS, "--import=./tests/e2e/speech-fixtures.mjs"].filter(Boolean).join(" "),
      WISPR_API_KEY: textOnly ? "" : "wisprbot-e2e",
      GEMINI_API_KEY: textOnly ? "" : "wisprbot-e2e",
      GOOGLE_CLOUD_PROJECT: "",
    },
  },
});
