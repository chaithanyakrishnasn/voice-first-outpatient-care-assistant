"use client";

import { useUi } from "../../../ui-language";
import { useClientReady } from "../../../../lib/use-client-ready";
import { useRef, useState } from "react";
import type { IntakeSubmission } from "../../../../lib/data";

export default function ClinicalReview({ id, draft, note }: {
  id: string; draft: IntakeSubmission["clinicalDraft"]; note?: IntakeSubmission["clinicalNote"];
}) {
  const { t } = useUi();
  const [current, setCurrent] = useState(draft);
  const [approved, setApproved] = useState(note);
  const [text, setText] = useState(draft.text);
  const [busy, setBusy] = useState(false);
  const disabled = !useClientReady() || busy;
  const [status, setStatus] = useState("");
  const retry = useRef<{ key: string; requestId: string } | undefined>(undefined);

  async function send(action: "save" | "approve") {
    setStatus("");
    setBusy(true);
    const payload = { action, revision: current.revision, ...(action === "save" ? { text } : {}) };
    const key = JSON.stringify(payload);
    if (retry.current?.key !== key) retry.current = { key, requestId: crypto.randomUUID() };
    try {
      const response = await fetch(`/api/intakes/${id}/review`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...payload, requestId: retry.current.requestId }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      setCurrent(result.clinicalDraft);
      setText(result.clinicalDraft.text);
      setApproved(result.clinicalNote);
      retry.current = undefined;
      setStatus(action === "save" ? "Draft saved. Review this revision before approving." : "Clinical note approved.");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Could not save the review.");
    } finally {
      setBusy(false);
    }
  }

  if (approved) return <section className="card">
    <div className="card-header">
      <h3>{t("Approved clinical note")}</h3>
      <span className="chip chip--success">{t("Revision")} {approved.revision}</span>
    </div>
    <p className="review-text">{approved.text}</p>
    {status && <p role="status">{t(status)}</p>}
  </section>;

  const changed = text !== current.text;
  return <section className="card card--raised">
    <div className="card-header">
      <div>
        <h3>{t("Clinical draft")}</h3>
        <p className="hint">{t("Edit the draft, save it as a new revision, then approve that exact revision.")}</p>
      </div>
      <span className="chip chip--accent">{t("Revision")} {current.revision}</span>
    </div>
    <label>{t("Clinical note text")}
      <textarea value={text} rows={9} maxLength={16000} disabled={disabled} onChange={(event) => setText(event.target.value)} />
    </label>
    <div className="action-bar">
      {status ? <p role="status" className="spacer">{t(status)}</p> : <span className="spacer" />}
      <button type="button" className="secondary" disabled={disabled || !changed || !text.trim()} onClick={() => void send("save")}>{t("Save draft revision")}</button>
      <button type="button" disabled={disabled || changed} onClick={() => void send("approve")}>{t("Approve revision")} {current.revision}</button>
    </div>
  </section>;
}
