"use client";

import { useUi } from "../ui-language";
import { useState } from "react";

export default function SignOut() {
  const { t } = useUi();
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);

  async function signOut() {
    setBusy(true);
    setError(false);
    try {
      const response = await fetch("/api/session", { method: "DELETE" });
      if (response.ok) {
        // Reset the client router cache when the authenticated identity changes.
        // eslint-disable-next-line @next/next/no-location-assign-relative-destination
        window.location.assign("/login");
        return;
      }
    } catch {
      // The session remains available for another attempt.
    }
    setError(true);
    setBusy(false);
  }

  return (
    <div>
      <button className="secondary" onClick={signOut} disabled={busy}>{t("Sign out")}</button>
      {error && <p className="error" role="alert">{t("Sign-out failed. Try again.")}</p>}
    </div>
  );
}
