"use client";

import { useClientReady } from "../../../../lib/use-client-ready";
import { useRef, useState } from "react";
import type { IntakeSubmission } from "../../../../lib/data";

export default function ClinicalReview({ id, draft, note }: {
  id: string; draft: IntakeSubmission["clinicalDraft"]; note?: IntakeSubmission["clinicalNote"];
}) {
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
    <h3>Approved clinical note</h3>
    <p>Revision {approved.revision}</p>
    <p className="review-text">{approved.text}</p>
    {status && <p role="status">{status}</p>}
  </section>;

  const changed = text !== current.text;
  return <section className="card">
    <h3>Clinical draft</h3>
    <p>Revision {current.revision}</p>
    <label>Clinical note text
      <textarea value={text} rows={8} maxLength={16000} disabled={disabled} onChange={(event) => setText(event.target.value)} />
    </label>
    <div className="voice-actions">
      <button type="button" className="secondary" disabled={disabled || !changed || !text.trim()} onClick={() => void send("save")}>Save draft revision</button>
      <button type="button" disabled={disabled || changed} onClick={() => void send("approve")}>Approve revision {current.revision}</button>
    </div>
    {status && <p role="status">{status}</p>}
  </section>;
}
