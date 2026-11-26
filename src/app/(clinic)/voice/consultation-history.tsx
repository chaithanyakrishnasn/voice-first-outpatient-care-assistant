import { translatedSentences } from "../../../lib/consultation/sentences";
import type { Exchange } from "../../../lib/voice/contracts";

export default function ConsultationHistory({ exchanges, disabled, replay, correct }: {
  exchanges: Exchange[];
  disabled: boolean;
  replay: (responseId: string, sentence?: number) => void;
  correct: (exchange: Exchange) => void;
}) {
  const turns = new Map<string, Exchange[]>();
  for (const exchange of exchanges) {
    const turnId = exchange.reply.consultation?.turnId;
    if (turnId) turns.set(turnId, [...(turns.get(turnId) ?? []), exchange]);
  }
  return <ol className="item-list">
    {[...turns.values()].map((history) => {
      const active = history.findLast(({ reply }) => reply.consultation?.status === "translated" || reply.consultation?.status === "unclear");
      const latest = history.at(-1)!;
      const turn = (active ?? latest).reply.consultation!;
      return <li key={turn.turnId}>
        <strong>{turn.speaker === "patient" ? "Patient" : "Clinician"}</strong>
        <p lang={turn.sourceLocale}><strong>Reviewed source</strong> {turn.originalText}</p>
        {active ? <>
          <p lang={active.reply.locale}><strong>{turn.status === "translated" ? "Translation" : "Needs staff review"}</strong> {active.reply.replyText}</p>
          <div className="voice-actions">
            {turn.status === "translated" && <button type="button" className="secondary" disabled={disabled}
              onClick={() => replay(active.reply.responseId)}>Replay translation</button>}
            <button type="button" className="secondary" disabled={disabled} onClick={() => correct(active)}>Correct this turn</button>
          </div>
          {turn.status === "translated" && <ol aria-label="Translation sentences" className="sentence-list">
            {translatedSentences(active.reply.replyText, active.reply.locale).map((sentence, index) => <li key={index}>
              <span lang={active.reply.locale}>{sentence}</span>
              <button type="button" className="secondary" disabled={disabled}
                onClick={() => replay(active.reply.responseId, index)}>Replay sentence {index + 1}</button>
            </li>)}
          </ol>}
        </> : <p>{turn.status === "cancelled" ? "Staff took over this turn." : "Waiting for source confirmation."}</p>}
        {latest.reply.consultation?.status === "review" && active && <p lang={latest.reply.locale}>
          <strong>Pending correction</strong> {latest.reply.replyText}
        </p>}
        {(history.some(({ generatedText }) => generatedText) || history.length > 1) && <details>
          <summary>Turn history</summary>
          <ol className="item-list">
            {history.map(({ requestId, reply, generatedText }) => <li key={requestId}>
              <strong>Revision {reply.consultation!.revision} · {reply.consultation!.status}</strong>
              <p lang={reply.locale}>{reply.replyText}</p>
              {generatedText && <p lang={reply.consultation!.sourceLocale}><strong>Generated transcript</strong> {generatedText}</p>}
            </li>)}
          </ol>
        </details>}
      </li>;
    })}
  </ol>;
}
