"use client";

import { useState } from "react";
import { useClientReady } from "../../../../lib/use-client-ready";
import { useUi } from "../../../ui-language";

export default function Acknowledge({ encounterId, questionId }: { encounterId: string; questionId: string }) {
  const ready = useClientReady();
  const { t } = useUi();
  const [status, setStatus] = useState<"ready" | "busy" | "saved" | "error">("ready");

  async function acknowledge() {
    setStatus("busy");
    try {
      const response = await fetch(`/api/questions/${encounterId}`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ questionId }),
      });
      setStatus(response.ok ? "saved" : "error");
    } catch {
      setStatus("error");
    }
  }

  return status === "saved" ? <p role="status">{t("Acknowledged by the care team")}</p> : <div>
    <button type="button" className="secondary" onClick={() => void acknowledge()} disabled={!ready || status === "busy"}>
      {t(status === "busy" ? "Saving…" : "Acknowledge")}
    </button>
    {status === "error" && <p role="alert" className="error">{t("Could not acknowledge the question. Try again.")}</p>}
  </div>;
}
