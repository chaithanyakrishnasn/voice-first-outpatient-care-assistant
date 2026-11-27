"use client";

import { useUi } from "../ui-language";
import { useState, type FormEvent } from "react";

export default function LoginForm() {
  const { t } = useUi();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setBusy(true);
    const data = new FormData(event.currentTarget);
    try {
      const response = await fetch("/api/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: data.get("email"), password: data.get("password") }),
      });
      if (response.ok) {
        // Reset the client router cache when the authenticated identity changes.
        // eslint-disable-next-line @next/next/no-location-assign-relative-destination
        window.location.assign("/");
        return;
      }
      setError(response.status === 401 ? "Email or password is incorrect." : "Sign-in is unavailable. Try again.");
    } catch {
      setError("Sign-in is unavailable. Try again.");
    }
    setBusy(false);
  }

  return (
    <form onSubmit={signIn}>
      <label>{t("Email")}<input name="email" type="email" autoComplete="username" maxLength={254} required /></label>
      <label>{t("Password")}<input name="password" type="password" autoComplete="current-password" maxLength={256} required /></label>
      {error && <p role="alert" className="error">{t(error)}</p>}
      <button disabled={busy}>{busy ? t("Signing in…") : t("Sign in")}</button>
    </form>
  );
}
