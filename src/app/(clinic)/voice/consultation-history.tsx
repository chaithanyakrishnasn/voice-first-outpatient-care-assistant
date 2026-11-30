import { useUi } from "../../ui-language";
import { translatedSentences } from "../../../lib/consultation/sentences";
import type { RecordedExchange } from "../../../lib/voice/contracts";

export default function ConsultationHistory({ exchanges, disabled, readOnly, replay, correct }: {
  exchanges: RecordedExchange[];
  disabled: boolean;
  readOnly: boolean;
  replay: (responseId: string, sentence?: number) => void;
  correct: (exchange: RecordedExchange) => void;
}) {
  const { t } = useUi();
  const turns = new Map<string, RecordedExchange[]>();
  for (const exchange of exchanges) {
    const turnId = exchange.reply.consultation?.turnId;
    if (turnId) turns.set(turnId, [...(turns.get(turnId) ?? []), exchange]);
  }
  return <ol className="item-list">
    {[...turns.values()].map((history) => {
      const active = history.findLast(({ reply }) => reply.consultation?.status === "translated" || reply.consultation?.status === "unclear");
      const latest = history.at(-1)!;
      const turn = (active ?? latest).reply.consultation!;
      return <li key={turn.turnId} className="consultation-turn">
        <span className="turn-speaker">{turn.speaker === "patient" ? t("Patient") : t("Clinician")}</span>
        <div className="turn-pair">
          <p lang={turn.sourceLocale} className="turn-source"><strong>{t("Reviewed source")}</strong>{turn.originalText}</p>
          {active ? <p lang={active.reply.locale} className="turn-translation">
            <strong>{turn.status === "translated" ? t("Translation") : t("Needs staff review")}</strong>{active.reply.replyText}
          </p> : <p className="turn-translation">{turn.status === "cancelled" ? t("Staff took over this turn.") : t("Waiting for source confirmation.")}</p>}
        </div>
        {active && <div className="voice-actions">
          {turn.status === "translated" && <button type="button" className="secondary small" disabled={disabled}
            onClick={() => replay(active.reply.responseId)}><span aria-hidden="true">▶</span>{t("Replay translation")}</button>}
          {!readOnly && <button type="button" className="ghost small" disabled={disabled} onClick={() => correct(active)}>{t("Correct this turn")}</button>}
        </div>}
        {active && turn.status === "translated" && <ol aria-label={t("Translation sentences")} className="sentence-list">
          {translatedSentences(active.reply.replyText, active.reply.locale).map((sentence, index) => <li key={index}>
            <span lang={active.reply.locale}>{sentence}</span>
            <button type="button" className="ghost small" disabled={disabled}
              onClick={() => replay(active.reply.responseId, index)}>{t("Replay sentence")} {index + 1}</button>
          </li>)}
        </ol>}
        {latest.reply.consultation?.status === "review" && active && <p lang={latest.reply.locale} className="callout">
          <strong>{t("Pending correction")}</strong> {latest.reply.replyText}
        </p>}
        {(history.some(({ generatedText }) => generatedText) || history.length > 1) && <details>
          <summary>{t("Turn history")}</summary>
          <ol className="item-list">
            {history.map(({ requestId, reply, generatedText }) => <li key={requestId}>
              <strong>{t("Revision")} {reply.consultation!.revision} · {t(reply.consultation!.status)}</strong>
              <p lang={reply.locale}>{reply.replyText}</p>
              {generatedText && <p lang={reply.consultation!.sourceLocale}><strong>{t("Generated transcript")}</strong> {generatedText}</p>}
            </li>)}
          </ol>
        </details>}
      </li>;
    })}
  </ol>;
}
