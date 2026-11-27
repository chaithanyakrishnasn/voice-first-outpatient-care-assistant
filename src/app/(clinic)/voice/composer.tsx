"use client";

import type { RefObject } from "react";
import type { Locale } from "../../../lib/data";
import { intakeCopy, type IntakeField } from "../../../lib/intake/draft";
import { maxAudioSeconds, type Speaker } from "../../../lib/voice/contracts";
import { useUi } from "../../ui-language";
import type { Conversation, ConversationProps } from "./use-conversation";

export const languages: Record<Locale, string> = {
  "te-IN": "Telugu", "ml-IN": "Malayalam", "en-IN": "Indian English",
};

export default function Composer({ c, props, transcriptRef }: {
  c: Conversation; props: ConversationProps; transcriptRef: RefObject<HTMLTextAreaElement | null>;
}) {
  const { t } = useUi();
  const { consultation, search, pending, prompt, editing, disabled, activeSpeaker, inputLocale, locale, recording, hydrated, busy } = c;
  const labels = intakeCopy[locale];
  const practice = !props.intake && !props.followUp && !props.personalRecords && !props.staffMode;
  const submitLabel = editing ? t("Review revision") : pending ? t("Send spoken or typed decision") : prompt ? t("Send answer")
    : search ? t("Search records") : consultation ? t("Review source before translating")
    : props.followUp || props.personalRecords ? t("Send request") : t("Send reviewed text");

  return <section className="card" aria-labelledby="composer-heading">
    <div className="card-header">
      <h2 id="composer-heading">{pending && !editing ? t("Respond to review") : t("Review your transcript")}</h2>
    </div>
    <form className="composer" onSubmit={c.send}>
      {props.intake && !c.exchanges.length && <p className="callout" lang={locale}>{labels.askReason}</p>}
      {props.intake && editing && <label>{t("Detail to correct")}
        <select value={c.field} disabled={disabled} onChange={(event) => {
          const next = event.target.value as IntakeField;
          c.setField(next);
          c.setTranscription(undefined);
          c.setText(next === "reason" ? c.draft?.reason ?? "" : next === "onset" ? c.draft?.onset ?? ""
            : next === "details" ? c.draft?.details.join("\n") ?? "" : "");
        }}>
          {(["reason", "onset", "details", "prior"] as const).map((value) =>
            <option value={value} key={value}>{labels[value]}</option>)}
        </select>
      </label>}

      <div className="composer-controls">
        {consultation ? <label>{t("Speaker for typed turn")}
          <select value={activeSpeaker} disabled={disabled || Boolean(pending || c.correctsResponseId)} onChange={(event) => {
            c.setSpeaker(event.target.value as Speaker);
            c.setText("");
            c.setTranscription(undefined);
          }}>
            <option value="patient">{t("Patient")}</option><option value="clinician">{t("Clinician")}</option>
          </select>
        </label> : <label>{t("Speaking language")}
          <select value={locale} disabled={disabled || Boolean(pending) || (props.intake && c.exchanges.length > 0)} onChange={(event) => c.setLocale(event.target.value as Locale)}>
            {Object.entries(languages).map(([code, name]) => <option key={code} value={code}>{name}</option>)}
          </select>
        </label>}
        {practice && !pending && <label>{t("Translate reply to")}
          <select value={c.targetLocale} disabled={disabled} onChange={(event) => c.setTargetLocale(event.target.value as Locale | "")}>
            <option value="">{t("Same language")}</option>
            {Object.entries(languages).filter(([code]) => code !== locale).map(([code, name]) => <option key={code} value={code}>{name}</option>)}
          </select>
        </label>}
      </div>

      {consultation && <p role="status" className="speaking-turn">
        {t("Speaking turn:")} {activeSpeaker === "patient" ? t("Patient") : t("Clinician")} · {languages[inputLocale]}
      </p>}

      {props.microphoneAvailable
        ? consultation ? <div className="speaker-lanes">
            {(["patient", "clinician"] as const).map((value) => <button key={value} type="button" className="secondary mic-button"
              disabled={!hydrated || busy || Boolean((pending || c.correctsResponseId || recording) && value !== activeSpeaker)}
              aria-pressed={recording && activeSpeaker === value} onClick={() => {
                if (recording) c.stopRecording();
                else {
                  if (c.speaker !== value) {
                    c.setText("");
                    c.setTranscription(undefined);
                  }
                  c.setSpeaker(value);
                  void c.startRecording(c.speakerLocale(value));
                }
              }}>
              <span>{recording && activeSpeaker === value ? t("Stop recording") : value === "patient" ? t("Patient push-to-talk") : t("Clinician push-to-talk")}</span>
              <span className="lane-language">{languages[c.speakerLocale(value)]}</span>
            </button>)}
          </div>
          : <div className="mic-row">
            <button type="button" className="secondary mic-button" disabled={!hydrated || busy} aria-pressed={recording}
              onClick={() => recording ? c.stopRecording() : void c.startRecording()}>
              {recording ? t("Stop recording") : t("Start recording")}
            </button>
            <span className="hint">{t("Recording stops after {seconds} seconds.").replace("{seconds}", String(maxAudioSeconds))}</span>
          </div>
        : <p className="hint">{t("In-app recording is unavailable. Type or use your dictation app in the transcript field.")}</p>}
      {c.micStatus && <p role="status">{t(c.micStatus)}</p>}
      {c.transcription && <details><summary>{t("Generated transcript")}</summary><p>{c.transcription.generatedText}</p></details>}

      <label>{t("Editable transcript")}
        <textarea ref={transcriptRef} rows={4} maxLength={1500} value={c.text} lang={inputLocale} required
          disabled={disabled} onChange={(event) => c.setText(event.target.value)} />
      </label>
      <div className="composer-submit">
        <button disabled={disabled || c.needsRefresh || !c.text.trim()}>{submitLabel}</button>
        {c.appointmentId && <button type="button" className="ghost" disabled={disabled || Boolean(pending)} onClick={() => {
          c.setAppointmentId(undefined);
          c.setText("");
        }}>{t("Clear selected appointment")}</button>}
        {c.correctsResponseId && <button type="button" className="ghost" disabled={disabled} onClick={() => {
          c.setCorrectsResponseId(undefined);
          c.setText("");
          c.setTranscription(undefined);
        }}>{t("Cancel correction")}</button>}
      </div>
    </form>
  </section>;
}
