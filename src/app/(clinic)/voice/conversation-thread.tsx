"use client";

import Link from "next/link";
import { recapText } from "../../../lib/care/recap-text";
import { formatDate } from "../../../lib/format";
import { useUi } from "../../ui-language";
import ConsultationHistory from "./consultation-history";
import type { Conversation, ConversationProps } from "./use-conversation";

export default function ConversationThread({ c, props, readOnly }: { c: Conversation; props: ConversationProps; readOnly: boolean }) {
  const { t, locale: uiLocale } = useUi();
  const { consultation, search, exchanges, lastReply, pending, disabled } = c;
  const label = consultation ? t("Consultation turns") : search || props.personalRecords ? t("Record results")
    : props.followUp ? t("Visit follow-up") : t("Practice replies");
  const heading = consultation ? t("Consultation turns") : search ? t("Record results") : props.intake ? t("Intake conversation")
    : props.followUp ? t("Visit follow-up") : t("Practice replies");

  return <section className="card thread-card" aria-label={label}>
    <h2>{heading}</h2>
    {exchanges.length === 0 && <p className="thread-empty">{t("Send a reviewed turn to see the reply here.")}</p>}
    {consultation ? <ConsultationHistory exchanges={exchanges} disabled={disabled || Boolean(pending)} readOnly={readOnly}
      replay={(responseId, sentence) => void c.replay(responseId, sentence)} correct={({ reply }) => {
        const turn = reply.consultation!;
        c.setSpeaker(turn.speaker);
        c.setCorrectsResponseId(reply.responseId);
        c.setText(turn.originalText);
        c.setTranscription(undefined);
      }} /> : exchanges.length > 0 && <ol className="thread">
      {exchanges.map(({ requestId, reviewedText, generatedText, reply }) => <li key={requestId}>
        {reviewedText && <div className="bubble bubble--user">
          <span className="bubble-label">{t("You")}</span>
          <p>{reviewedText}</p>
          {generatedText && <details><summary>{t("Generated transcript")}</summary><p>{generatedText}</p></details>}
        </div>}
        {(reply !== lastReply || !c.stepVisible) && <div className="bubble bubble--reply">
          <span className="bubble-label">WisprBot</span>
          <p className="review-text" role={reply === lastReply ? "status" : undefined} lang={reply.locale}>{reply.replyText}</p>
        </div>}
        {reply.recap && <div className="recap-result">
          <h3>{t("Clinician-approved visit recap")}</h3>
          <Link href={{ pathname: "/patient", query: { encounterId: reply.recap.encounterId } }}>
            {t("Source visit")} · {formatDate(new Date(reply.recap.encounterDate), uiLocale)}
          </Link>
          <p lang={reply.recap.locale} className="review-text">{recapText(reply.recap, reply.recap.part)}</p>
          <div className="voice-actions">
            {([["full", "Play full recap"], ["follow-up", "Play follow-up date"], ["contact", "Play clinic contact"]] as const)
              .map(([part, label]) => <button key={part} type="button" className="secondary small" disabled={disabled}
                onClick={() => void c.replay(reply.responseId, undefined, part)}>{t(label)}</button>)}
          </div>
        </div>}
      </li>)}
    </ol>}

    {props.personalRecords && lastReply?.sourceRefs.length ? <>
      <h3 className="thread-sources">{t("Sources")}</h3>
      <ul className="item-list">
        {lastReply.sourceRefs.map((source) => <li key={source.id}>
          <Link href={`/documents/${source.id}`}>{source.title}</Link>
          <span>{source.date}{source.status === "pending" && ` · ${t("Pending")}`}</span>
        </li>)}
      </ul>
    </> : null}

    {!pending && search && lastReply?.sourceRefs.length ? <ol className="item-list">
      {lastReply.sourceRefs.map((source, index) => <li key={source.id}>
        {readOnly || lastReply.openedSourceId === source.id
          ? <Link href={`/documents/${source.id}`}>{source.title}</Link>
          : <button type="button" className="secondary" disabled={disabled || c.needsRefresh} onClick={() => c.decide("select", source.id)}>
            {index + 1}. {source.title}</button>}
        <span>{source.date}{source.status === "pending" && ` · ${t("Pending")}`}</span>
      </li>)}
    </ol> : null}

    <div className="voice-actions">
      {!readOnly && props.personalRecords && lastReply?.canSetReminder && <button type="button" disabled={disabled || Boolean(pending)}
        onClick={() => c.quickTurn("Set a reminder")}>{t("Review reminder schedule")}</button>}
      {!consultation && lastReply && <button type="button" className="secondary small" disabled={disabled} onClick={() => void c.replay()}>
        <span aria-hidden="true">▶</span>{t("Replay latest reply")}</button>}
    </div>
    {c.audioStatus && <p role="status">{t(c.audioStatus)}</p>}
  </section>;
}
