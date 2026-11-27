"use client";

import type { ReactNode } from "react";
import { slotLabel } from "../../../lib/care/intent";
import { recapText } from "../../../lib/care/recap-text";
import { formatDate } from "../../../lib/format";
import { useUi } from "../../ui-language";
import type { Conversation } from "./use-conversation";

export function FollowUpPanel({ c, caregiver }: { c: Conversation; caregiver: boolean }) {
  const { t, locale: uiLocale } = useUi();
  const { visitRecap, exchanges, appointments, disabled, pending } = c;
  const locked = disabled || Boolean(pending);
  const showRecap = visitRecap && !exchanges.some(({ reply }) => reply.recap?.encounterId === visitRecap.encounterId);

  return <>
    <section className="card" aria-labelledby="follow-up-actions">
      <h2 id="follow-up-actions">{t("What would you like to do?")}</h2>
      <div className="voice-actions">
        {!caregiver && <button type="button" className="secondary" disabled={locked}
          onClick={() => c.quickTurn("Read my visit instructions")}>{t("Show visit recap")}</button>}
        <button type="button" className="secondary" disabled={locked}
          onClick={() => c.quickTurn("Book a follow-up appointment")}>{t("Find follow-up appointments")}</button>
      </div>
      {showRecap && <div className="recap-result follow-up-recap">
        <h3>{t("Clinician-approved visit recap")}</h3>
        <p className="hint">{formatDate(new Date(visitRecap.encounterDate), uiLocale)}</p>
        <p lang={visitRecap.locale} className="review-text">{recapText(visitRecap, "full")}</p>
      </div>}
    </section>
    <section className="card" aria-labelledby="upcoming-appointments">
      <h2 id="upcoming-appointments" tabIndex={-1}>{t("Upcoming appointments")}</h2>
      {appointments.length === 0 && <p>{t("No upcoming appointments.")}</p>}
      <ul className="item-list">
        {appointments.map(({ id, slot }) => <li key={id}>
          <strong>{slotLabel(slot, uiLocale)}</strong>
          <span>{t("Reference")} {id}</span>
          <div className="voice-actions">
            <button type="button" className="secondary small" disabled={locked} onClick={() => {
              c.setAppointmentId(id);
              c.setText("Reschedule my appointment");
              c.focusTranscript();
              c.setTranscription(undefined);
            }}>{t("Reschedule")}</button>
            <button type="button" className="ghost small" disabled={locked}
              onClick={() => c.quickTurn("Cancel my appointment", { appointmentId: id })}>{t("Cancel appointment")}</button>
          </div>
        </li>)}
      </ul>
    </section>
  </>;
}

export function RecordsPanel({ c, records }: { c: Conversation; records?: ReactNode }) {
  const { t } = useUi();
  const locked = c.disabled || Boolean(c.pending);
  return <>
    <section className="card" aria-labelledby="record-shortcuts">
      <h2 id="record-shortcuts">{t("Quick questions")}</h2>
      <div className="voice-actions">
        <button type="button" className="secondary" disabled={locked} onClick={() => c.quickTurn("Read my latest prescription")}>{t("Latest prescription")}</button>
        <button type="button" className="secondary" disabled={locked} onClick={() => c.quickTurn("Show this visit's report")}>{t("This visit’s report")}</button>
      </div>
    </section>
    {records}
  </>;
}
