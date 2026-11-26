import { NextResponse } from "next/server";
import { collection } from "../../../lib/data";
import { privateHeaders, privateJson, sameOrigin } from "../../../lib/http";
import { verifyPassword } from "../../../lib/password";
import { endSession, sessionCookie, sessionMaxAge, startSession } from "../../../lib/session";

const cookieOptions = {
  httpOnly: true,
  sameSite: "lax" as const,
  path: "/",
  secure: process.env.APP_ORIGIN?.startsWith("https://") ?? false,
};
const unknownAccountHash = `${"0".repeat(32)}:${"0".repeat(128)}`;

export async function POST(request: Request) {
  if (!sameOrigin(request)) return privateJson({ error: "Request origin is invalid." }, 403);
  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || !("email" in body) || !("password" in body)
    || typeof body.email !== "string" || typeof body.password !== "string"
    || body.email.length > 254 || body.password.length > 256) {
    return privateJson({ error: "Enter a valid email and password." }, 400);
  }

  const account = await collection("accounts").findOne({ email: body.email.trim().toLowerCase() });
  const valid = await verifyPassword(body.password, account?.passwordHash ?? unknownAccountHash);
  if (!account || !valid) return privateJson({ error: "Email or password is incorrect." }, 401);
  await endSession();
  const token = await startSession(account._id);
  const response = NextResponse.json({ role: account.role }, { headers: privateHeaders });
  response.cookies.set(sessionCookie, token, { ...cookieOptions, maxAge: sessionMaxAge });
  return response;
}

export async function DELETE(request: Request) {
  if (!sameOrigin(request)) return privateJson({ error: "Request origin is invalid." }, 403);
  await endSession();
  const response = new NextResponse(null, { status: 204, headers: privateHeaders });
  response.cookies.set(sessionCookie, "", { ...cookieOptions, maxAge: 0 });
  return response;
}
