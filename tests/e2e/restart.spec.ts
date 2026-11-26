import { spawn, type ChildProcess } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:net";
import { expect, test } from "@playwright/test";

async function freePort() {
  const server = createServer().listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  server.close();
  await once(server, "close");
  if (!address || typeof address === "string") throw new Error("Could not reserve a restart test port.");
  return address.port;
}

async function stop(server: ChildProcess | undefined) {
  if (!server || server.exitCode !== null || server.signalCode) return;
  const exited = once(server, "exit");
  server.kill("SIGTERM");
  await exited;
}

test("restores and confirms a pending review after a production process restart", async ({ playwright }) => {
  test.skip(process.env.WISPRBOT_E2E_PRODUCTION !== "1", "Run against the built app for the process restart check.");
  test.setTimeout(60_000);
  const port = await freePort();
  const origin = `http://127.0.0.1:${port}`;
  const request = await playwright.request.newContext({ baseURL: origin, extraHTTPHeaders: { Origin: origin } });
  let server: ChildProcess | undefined;
  function start() {
    return spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "--hostname", "127.0.0.1", "--port", String(port)], {
      env: { ...process.env, APP_ORIGIN: origin, WISPR_API_KEY: "", GEMINI_API_KEY: "", GOOGLE_CLOUD_PROJECT: "" },
      stdio: "ignore",
    });
  }
  async function waitForServer() {
    await expect.poll(async () => {
      if (server?.exitCode !== null) return false;
      const response = await fetch(`${origin}/login`, { signal: AbortSignal.timeout(800) }).catch(() => null);
      return response?.ok ?? false;
    }, { timeout: 15_000 }).toBe(true);
  }

  try {
    server = start();
    await waitForServer();
    expect((await request.post("/api/session", {
      data: { email: "asha@wisprbot.example", password: process.env.DEMO_ACCOUNT_PASSWORD },
    })).status()).toBe(200);
    const opened = await request.post("/api/conversations", { data: { surface: "practice", locale: "en-IN" } });
    expect(opened.status()).toBe(201);
    const { conversationId } = await opened.json();
    const path = `/api/conversations/${conversationId}`;
    const text = "I am not sure whether the demo report arrived.";
    const prepared = await request.post(`${path}/turns`, {
      data: { requestId: randomUUID(), reviewedText: text, locale: "en-IN" },
    });
    const { pendingDecision } = await prepared.json();
    expect(pendingDecision.kind).toBe("review");

    await stop(server);
    server = start();
    await waitForServer();
    const restored = await request.get(path);
    expect(restored.status()).toBe(200);
    expect((await restored.json()).pendingDecision).toEqual(pendingDecision);
    const { decisionId, revision } = pendingDecision;
    const committed = await request.post(`${path}/decisions`, {
      data: { requestId: randomUUID(), decisionId, revision, decision: "confirm" },
    });
    expect((await committed.json()).replyText).toBe("Practice review confirmed.");
  } finally {
    await stop(server);
    await request.dispose();
  }
});
