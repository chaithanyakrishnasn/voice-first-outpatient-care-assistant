"use client";

import Link from "next/link";
import type { RefObject } from "react";
import { useUi } from "../../ui-language";
import type { Conversation, ConversationProps } from "./use-conversation";

export default function CurrentStep({ c, props, headingRef }: {
  c: Conversation; props: ConversationProps; headingRef: RefObject<HTMLHeadingElement | null>;
}) {
  const { t } = useUi();
  const { lastReply, pending, prompt, consultation, search, disabled, needsRefresh } = c;
  const blocked = disabled || needsRefresh;
  const appointmentConfirmation = lastReply?.appointmentAction === "book" ? t("Confirm booking")
    : lastReply?.appointmentAction === "reschedule" ? t("Confirm reschedule")
    : lastReply?.appointmentAction === "cancel" ? t("Confirm cancellation") : t("Confirm appointment change");
  const confirmLabel = consultation ? t("Confirm and translate") : props.intake ? t("Confirm and send")
    : props.followUp ? appointmentConfirmation : lastReply?.recordAction === "reminder" ? t("Confirm reminder")
    : lastReply?.recordAction === "question" ? t("Send to care team") : t("Confirm");

  return <section className="card active-step" aria-labelledby="current-step-heading">
    <div className="step-meta">
      <h2 id="current-step-heading" ref={headingRef} tabIndex={-1}>{pending ? t("Current review") : prompt ? t("Next question") : t("Result")}</h2>
      {pending && <span className="chip chip--accent chip--plain">{t("Review")} {pending.revision}</span>}
    </div>
    {lastReply && <p className="review-text" role="status" lang={lastReply.locale}>{lastReply.replyText}</p>}

    {(props.followUp || props.personalRecords) && lastReply?.careOptions?.length ? <ol className="option-list">
      {lastReply.careOptions.map(({ id, label }, index) => <li key={id}>
        <button type="button" className="secondary" disabled={blocked} onClick={() => c.decide("choose", id)}>{index + 1}. {label}</button>
      </li>)}
    </ol> : null}

    {pending && search && lastReply?.sourceRefs.length ? <ol className="option-list">
      {lastReply.sourceRefs.map((source, index) => <li key={source.id}>
        {lastReply.openedSourceId === source.id
          ? <Link href={`/documents/${source.id}`}>{source.title}</Link>
          : <button type="button" className="secondary" disabled={blocked} onClick={() => c.decide("select", source.id)}>
            {index + 1}. {source.title}</button>}
        <span className="hint">{source.date}{source.status === "pending" && ` · ${t("Pending")}`}</span>
      </li>)}
    </ol> : null}

    {pending && <div className="voice-actions" role="group" aria-label={t("Pending review decision")}>
      {pending.kind === "review" && pending.readbackText.trim() && <button type="button" disabled={blocked} onClick={() => c.decide("confirm")}>{confirmLabel}</button>}
      {pending.readbackText.trim() && lastReply?.recordAction !== "reminder" && <button type="button" className="secondary" disabled={blocked} onClick={() => {
        c.setEditing(true);
        c.focusTranscript();
        c.setField("onset");
        c.setTranscription(undefined);
        c.setText(props.intake ? c.draft?.onset ?? "" : props.followUp ? "" : pending.readbackText);
      }}>
        {lastReply?.clarificationChoices?.find(({ decision }) => decision === "edit")?.label ?? t("Edit")}
      </button>}
      <button type="button" className="ghost" disabled={blocked} onClick={() => c.decide("cancel")}>
        {consultation ? t("Staff take over") : lastReply?.clarificationChoices?.find(({ decision }) => decision === "cancel")?.label ?? (props.followUp ? t("Discard request") : t("Cancel"))}
      </button>
    </div>}
    {pending && <p className="hint">{t("You can also answer by speaking or typing below.")}</p>}
  </section>;
}
