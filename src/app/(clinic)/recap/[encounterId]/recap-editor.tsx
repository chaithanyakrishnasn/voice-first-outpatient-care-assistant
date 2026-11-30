"use client";

import { useUi } from "../../../ui-language";
import { useClientReady } from "../../../../lib/use-client-ready";
import { useRef, useState, type FormEvent } from "react";
import type { RecapDraft } from "../../../../lib/care/types";
import type { Locale } from "../../../../lib/data";
import { languageNames } from "../../../../lib/locales";

export default function RecapEditor({ initial, encounterId, patientLocale }: {
  initial?: RecapDraft; encounterId: string; patientLocale: Locale;
}) {
  const { t } = useUi();
  const [current, setCurrent] = useState(initial);
  const [instructions, setInstructions] = useState(initial?.instructions ?? "");
  const [summary, setSummary] = useState(initial?.locale === patientLocale ? initial.summary : "");
  const [date, setDate] = useState(initial?.followUpDate ?? "");
  const [contact, setContact] = useState(initial?.contact ?? "");
  const [busy, setBusy] = useState(false);
  const disabled = !useClientReady() || busy;
  const [status, setStatus] = useState("");
  const retry = useRef<{ key: string; id: string } | undefined>(undefined);
  const previousLanguage = current && current.locale !== patientLocale;
  const changed = previousLanguage || instructions !== (current?.instructions ?? "") || summary !== (current?.summary ?? "")
    || date !== (current?.followUpDate ?? "") || contact !== (current?.contact ?? "");
  const language = t(languageNames[patientLocale]);

  async function submit(action: "save" | "share") {
    setBusy(true);
    setStatus("");
    const payload = { action, revision: current?.revision ?? 0, ...(action === "save" ? {
      instructions, summary, followUpDate: date || undefined, contact,
    } : {}) };
    const key = JSON.stringify(payload);
    if (retry.current?.key !== key) retry.current = { key, id: crypto.randomUUID() };
    try {
      const response = await fetch(`/api/recaps/${encounterId}`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...payload, requestId: retry.current.id }),
      });
      const saved = await response.json();
      if (!response.ok) throw new Error(saved.error);
      setCurrent(saved);
      setInstructions(saved.instructions);
      setSummary(saved.summary);
      setDate(saved.followUpDate ?? "");
      setContact(saved.contact);
      retry.current = undefined;
      setStatus(action === "share" ? "Recap shared with the patient." : saved.summary
        ? "Draft saved. Review the patient-language text before sharing."
        : "Instructions saved. Enter the patient-language recap to continue.");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "The recap could not be saved.");
    } finally {
      setBusy(false);
    }
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void submit("save");
  }

  return <form className="card recap-editor" onSubmit={save}>
    <div className="card-header">
      <div>
        <h2>{t("Recap draft")}</h2>
        <p className="hint">{t("Saving creates a new revision. Sharing publishes that exact revision to the patient.")}</p>
      </div>
      {current && <div className="step-meta">
        <span className="chip chip--accent chip--plain">{t("Revision")} {current.revision}</span>
        <span className={`chip ${current.shared ? "chip--success" : "chip--warn"}`}>{current.shared ? t("Shared with patient") : t("Awaiting clinician approval")}</span>
      </div>}
    </div>
    <div className="recap-panes">
      <div className="recap-pane">
        <label>{t("Clinician-approved instructions")}
          <textarea rows={6} maxLength={1500} required disabled={disabled} value={instructions} onChange={(event) => {
            setInstructions(event.target.value);
            setSummary("");
          }} />
        </label>
        <label>{t("Follow-up date")}<input type="date" value={date} disabled={disabled} onChange={(event) => setDate(event.target.value)} /></label>
        <label>{t("Clinic contact")}<input type="text" required maxLength={200} value={contact} disabled={disabled}
          onChange={(event) => setContact(event.target.value)} /></label>
      </div>
      <div className="recap-pane recap-pane--patient">
        {previousLanguage && current.summary && <details>
          <summary>{t("Previous recap in its original language")}</summary>
          <p lang={current.locale}>{current.summary}</p>
        </details>}
        <label>{t("Patient recap in")} {language}
          <textarea rows={9} maxLength={1500} disabled={disabled} value={summary} lang={patientLocale}
            onChange={(event) => setSummary(event.target.value)} />
        </label>
        <p className="hint">{t("Leave the patient recap blank to draft it from the instructions. Review the result before sharing.")}</p>
      </div>
    </div>
    <div className="action-bar">
      {status ? <p role="status" className="spacer">{t(status)}</p> : <span className="spacer" />}
      <button type="submit" className="secondary" disabled={disabled || !changed}>{t("Save recap draft")}</button>
      {current && !current.shared && !previousLanguage && <button type="button" disabled={disabled || changed || !summary.trim()} onClick={() => void submit("share")}>
        {t("Approve and share revision")} {current.revision}</button>}
    </div>
  </form>;
}
