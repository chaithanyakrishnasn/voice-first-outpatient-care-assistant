import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { collection, type Actor } from "./data";
import { preferredLocale } from "./locales";

export const sessionCookie = "wisprbot_session";
export const sessionMaxAge = 60 * 60 * 8;
const tokenHash = (token: string) => createHash("sha256").update(token).digest("hex");

export async function currentActor(): Promise<Actor | null> {
  const token = (await cookies()).get(sessionCookie)?.value;
  if (!token) return null;
  const session = await collection("sessions").findOne({
    _id: tokenHash(token),
    expiresAt: { $gt: new Date() },
  });
  if (!session) return null;
  const account = await collection("accounts").findOne({ _id: session.accountId });
  if (!account) return null;
  const { _id, name, role, locale } = account;
  return { _id, name, role, locale: preferredLocale(locale) ?? "en-IN" };
}

export async function startSession(accountId: string) {
  const token = randomBytes(32).toString("base64url");
  await collection("sessions").insertOne({
    _id: tokenHash(token),
    accountId,
    expiresAt: new Date(Date.now() + sessionMaxAge * 1000),
  });
  return token;
}

export async function endSession() {
  const token = (await cookies()).get(sessionCookie)?.value;
  if (token) await collection("sessions").deleteOne({ _id: tokenHash(token) });
}
