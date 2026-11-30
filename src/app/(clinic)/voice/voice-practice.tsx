"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { useUi } from "../../ui-language";
import Composer from "./composer";
import ConversationThread from "./conversation-thread";
import CurrentStep from "./current-step";
import { FollowUpPanel, RecordsPanel } from "./side-panels";
import { useConversation, type ConversationProps } from "./use-conversation";

export default function VoicePractice({ records, restartHref, ...props }: ConversationProps & {
  records?: ReactNode; restartHref?: { pathname: string; query: Record<string, string | undefined> };
}) {
  const { t } = useUi();
  const readOnly = Boolean(restartHref);
  const { conversation: c, headingRef, transcriptRef } = useConversation({ ...props, readOnly });
  const hasAside = !readOnly && (props.followUp || props.personalRecords);

  return (
    <div className={`voice-layout${hasAside ? " has-aside" : ""}`}>
      {hasAside && <aside className="voice-aside">
        {props.followUp ? <FollowUpPanel c={c} caregiver={props.caregiver} /> : <RecordsPanel c={c} records={records} />}
      </aside>}
      <div className="voice-main">
        {restartHref && <div className="callout">
          <p>{t("This conversation is read-only because its speaking language has changed.")}</p>
          <Link className="action-link secondary" href={restartHref}>{t("Start a new conversation")}</Link>
        </div>}
        <ConversationThread c={c} props={props} readOnly={readOnly} />
        {c.stepVisible && <CurrentStep c={c} props={props} headingRef={headingRef} />}
        {c.error && <div className="callout callout--danger">
          <p className="error" role="alert">{t(c.error)}</p>
          {c.needsRefresh && <button type="button" onClick={() => void c.refreshReview()} disabled={c.busy}>{t("Refresh review")}</button>}
        </div>}
        {!readOnly && !c.closed && <Composer c={c} props={props} transcriptRef={transcriptRef} />}
      </div>
    </div>
  );
}
