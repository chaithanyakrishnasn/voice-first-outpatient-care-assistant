"use client";

import { useUi } from "../ui-language";
import { useState, type FormEvent } from "react";

export default function LoginForm() {
  const { t } = useUi();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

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
    <form className="login-form" onSubmit={signIn}>
      <label>{t("Email")}<input name="email" type="email" autoComplete="username" maxLength={254} required /></label>
      <div className="login-field">
        <label id="login-password-label" htmlFor="login-password">{t("Password")}</label>
        <div className="login-password">
          <input id="login-password" name="password" type={showPassword ? "text" : "password"}
            autoComplete="current-password" maxLength={256} spellCheck={false} autoCapitalize="off" required />
          <button className="ghost" type="button" aria-controls="login-password" aria-describedby="login-password-label"
            onClick={() => setShowPassword(!showPassword)}>{t(showPassword ? "Hide" : "Show")}</button>
        </div>
      </div>
      {error && <p role="alert" className="error">{t(error)}</p>}
      <button className="login-submit" type="submit" disabled={busy}>{busy ? t("Signing in…") : t("Sign in")}</button>
    </form>
  );
}
