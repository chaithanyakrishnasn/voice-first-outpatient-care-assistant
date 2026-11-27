"use client";

import type { ReactNode } from "react";
import { useUi } from "../../ui-language";
import Composer from "./composer";
import ConversationThread from "./conversation-thread";
import CurrentStep from "./current-step";
import { FollowUpPanel, RecordsPanel } from "./side-panels";
import { useConversation, type ConversationProps } from "./use-conversation";

export default function VoicePractice({ records, ...props }: ConversationProps & { records?: ReactNode }) {
  const { t } = useUi();
  const { conversation: c, headingRef, transcriptRef } = useConversation(props);
  const hasAside = props.followUp || props.personalRecords;

  return (
    <div className={`voice-layout${hasAside ? " has-aside" : ""}`}>
      {hasAside && <aside className="voice-aside">
        {props.followUp ? <FollowUpPanel c={c} caregiver={props.caregiver} /> : <RecordsPanel c={c} records={records} />}
      </aside>}
      <div className="voice-main">
        <ConversationThread c={c} props={props} />
        {c.stepVisible && <CurrentStep c={c} props={props} headingRef={headingRef} />}
        {c.error && <div className="callout callout--danger">
          <p className="error" role="alert">{t(c.error)}</p>
          {c.needsRefresh && <button type="button" onClick={() => void c.refreshReview()} disabled={c.busy}>{t("Refresh review")}</button>}
        </div>}
        {!c.closed && <Composer c={c} props={props} transcriptRef={transcriptRef} />}
      </div>
    </div>
  );
}
