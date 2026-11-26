"use client";

import { recapText } from "../../../lib/care/recap-text";
import { slotLabel } from "../../../lib/care/intent";
import type { ExistingAppointment, RecapPart } from "../../../lib/care/types";
import { formatDate } from "../../../lib/format";
import Link from "next/link";
import { useClientReady } from "../../../lib/use-client-ready";
import ConsultationHistory from "./consultation-history";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { intakeCopy, type IntakeField } from "../../../lib/intake/draft";
import type { Locale } from "../../../lib/data";
import { maxAudioSeconds, type Exchange, type Speaker } from "../../../lib/voice/contracts";
import { convertRecording } from "../../../lib/voice/wav";

const languages: Record<Locale, string> = {
  "te-IN": "Telugu", "ml-IN": "Malayalam", "en-IN": "Indian English",
};

async function post(path: string, body: object | FormData) {
  const response = await fetch(path, body instanceof FormData ? { method: "POST", body } : {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
  if (!response.ok) {
    const result = await response.json().catch(() => null);
    throw new Error(result?.error ?? "Request failed. Try again.");
  }
  return response;
}

interface Props {
  intake: boolean;
  followUp: boolean;
  personalRecords: boolean;
  caregiver: boolean;
  initialAppointments: ExistingAppointment[];
  staffMode?: "consultation" | "record-search";
  staffLocale: Locale;
  patientLocale?: Locale;
  initialConversationId?: string;
  initialLocale: Locale;
  initialExchanges: Exchange[];
  patientId?: string;
  encounterId?: string;
  microphoneAvailable: boolean;
}

export default function VoicePractice(props: Props) {
  const hydrated = useClientReady();
  const consultation = props.staffMode === "consultation";
  const search = props.staffMode === "record-search";
  const [speaker, setSpeaker] = useState<Speaker>("clinician");
  const [correctsResponseId, setCorrectsResponseId] = useState<string>();
  const [appointments, setAppointments] = useState(props.initialAppointments);
  const [appointmentId, setAppointmentId] = useState<string>();
  const [id, setId] = useState(props.initialConversationId);
  const [locale, setLocale] = useState(props.initialLocale);
  const [targetLocale, setTargetLocale] = useState<Locale | "">("");
  const [exchanges, setExchanges] = useState(props.initialExchanges);
  const [text, setText] = useState("");
  const [transcription, setTranscription] = useState<{ transcriptionId: string; generatedText: string }>();
  const [editing, setEditing] = useState(false);
  const [field, setField] = useState<IntakeField>("onset");
  const [busy, setBusy] = useState(false);
  const [micStatus, setMicStatus] = useState("");
  const [recording, setRecording] = useState(false);
  const [error, setError] = useState("");
  const [audioStatus, setAudioStatus] = useState("");
  const capture = useRef<MediaRecorder | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const timeout = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const disposed = useRef(false);
  const audio = useRef<{ player: HTMLAudioElement; url: string } | undefined>(undefined);
  const retry = useRef<{ signature: string; requestId: string } | undefined>(undefined);
  const lastReply = exchanges.at(-1)?.reply;
  const pending = lastReply?.pendingDecision;
  const activeSpeaker = pending && consultation ? lastReply?.consultation?.speaker ?? speaker : speaker;
  const speakerLocale = (value: Speaker) => value === "patient" ? props.patientLocale ?? "te-IN" : props.staffLocale;
  const inputLocale = consultation ? speakerLocale(activeSpeaker) : locale;
  const disabled = !hydrated || busy || recording;
  const closed = lastReply?.submittedIntakeId || lastReply?.intakeCancelled;
  const draft = exchanges.at(-1)?.intake;
  const prompt = exchanges.at(-1)?.intakePrompt;
  const labels = intakeCopy[locale];

  useEffect(() => {
    disposed.current = false;
    return () => {
      disposed.current = true;
      clearTimeout(timeout.current);
      stream.current?.getTracks().forEach((track) => track.stop());
      audio.current?.player.pause();
      if (audio.current) URL.revokeObjectURL(audio.current.url);
    };
  }, []);

  async function ensureConversation() {
    if (id) return id;
    const response = await post("/api/conversations", {
      surface: props.staffMode ?? (props.personalRecords ? "personal-records" : props.followUp ? "follow-up" : props.intake ? "intake" : "practice"), locale, patientId: props.patientId, encounterId: props.encounterId,
    });
    const { conversationId } = await response.json() as { conversationId: string };
    setId(conversationId);
    const url = new URL(window.location.href);
    url.searchParams.set("conversationId", conversationId);
    window.history.replaceState(null, "", url);
    return conversationId;
  }

  async function startRecording(captureLocale = inputLocale) {
    setError("");
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setMicStatus("Microphone capture is unavailable. Type or dictate into the transcript field.");
      return;
    }
    setBusy(true);
    setMicStatus("Requesting microphone access…");
    try {
      stream.current = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (disposed.current) {
        stream.current.getTracks().forEach((track) => track.stop());
        return;
      }
      const recorder = new MediaRecorder(stream.current);
      capture.current = recorder;
      const chunks: Blob[] = [];
      recorder.ondataavailable = ({ data }) => { if (data.size) chunks.push(data); };
      recorder.onstop = async () => {
        clearTimeout(timeout.current);
        stream.current?.getTracks().forEach((track) => track.stop());
        capture.current = null;
        if (disposed.current) return;
        setRecording(false);
        setBusy(true);
        setMicStatus("Transcribing…");
        try {
          const wav = await convertRecording(new Blob(chunks, { type: recorder.mimeType }));
          const form = new FormData();
          form.set("audio", wav, "recording.wav");
          form.set("locale", captureLocale);
          form.set("conversationId", await ensureConversation());
          const result = await (await post("/api/speech/transcribe", form)).json();
          setTranscription(result);
          setText(result.generatedText);
          setMicStatus("Generated transcript ready. Review it before sending.");
        } catch {
          setMicStatus("Transcription failed. Try recording again or use the transcript field.");
        } finally {
          setBusy(false);
        }
      };
      recorder.onerror = () => {
        clearTimeout(timeout.current);
        recorder.onstop = null;
        capture.current = null;
        stream.current?.getTracks().forEach((track) => track.stop());
        setRecording(false);
        setMicStatus("Recording failed. Try again or use the transcript field.");
      };
      recorder.start();
      timeout.current = setTimeout(() => {
        if (recorder.state === "recording") recorder.stop();
      }, maxAudioSeconds * 1000);
      setRecording(true);
      setMicStatus("Recording…");
    } catch {
      stream.current?.getTracks().forEach((track) => track.stop());
      setMicStatus("Microphone access is unavailable. Type or dictate into the transcript field.");
    } finally {
      setBusy(false);
    }
  }

  async function submit(path: "turns" | "decisions", payload: object) {
    setBusy(true);
    setError("");
    setAudioStatus("");
    audio.current?.player.pause();
    try {
      const conversationId = await ensureConversation();
      const signature = JSON.stringify({ path, payload });
      if (retry.current?.signature !== signature) retry.current = { signature, requestId: crypto.randomUUID() };
      await post(`/api/conversations/${conversationId}/${path}`, { ...payload, requestId: retry.current.requestId });
      const response = await fetch(`/api/conversations/${conversationId}`, { cache: "no-store" });
      if (!response.ok) throw new Error("The conversation could not be refreshed. Retry or reload the page.");
      const result = await response.json() as { exchanges: Exchange[]; appointments?: ExistingAppointment[] };
      setExchanges(result.exchanges);
      if (result.appointments) setAppointments(result.appointments);
      setAppointmentId(undefined);
      retry.current = undefined;
      setText("");
      setTranscription(undefined);
      setEditing(false);
      setCorrectsResponseId(undefined);
      setMicStatus("");
    } catch (error) {
      setError(error instanceof Error ? error.message : "Request failed. Try again.");
    } finally {
      setBusy(false);
    }
  }

  function decide(decision: "confirm" | "edit" | "cancel" | "select" | "choose", optionId?: string) {
    if (!pending) return;
    void submit("decisions", {
      decision, decisionId: pending.decisionId, revision: pending.revision, ...(decision === "choose" ? { optionId } : { sourceId: optionId }),
      ...(decision === "edit" ? { reviewedText: text.trim(), transcriptionId: transcription?.transcriptionId, ...(props.intake ? { field } : {}) } : {}),
    });
  }

  function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!text.trim()) return;
    if (editing && pending) {
      decide("edit");
      return;
    }
    void submit("turns", {
      reviewedText: text.trim(), locale: inputLocale, targetLocale: targetLocale || undefined,
      ...(consultation ? { speaker: activeSpeaker, correctsResponseId } : {}),
      transcriptionId: transcription?.transcriptionId, appointmentId,
      decisionId: pending?.decisionId, revision: pending?.revision,
    });
  }

  async function replay(responseId = lastReply?.responseId, sentence?: number, recapPart?: RecapPart) {
    if (!id || !responseId) return;
    setBusy(true);
    setAudioStatus("Loading audio…");
    try {
      audio.current?.player.pause();
      if (audio.current) URL.revokeObjectURL(audio.current.url);
      audio.current = undefined;
      const response = await post("/api/speech/playback", { conversationId: id, responseId, sentence, recapPart });
      const url = URL.createObjectURL(await response.blob());
      if (disposed.current) {
        URL.revokeObjectURL(url);
        return;
      }
      const player = new Audio(url);
      audio.current = { player, url };
      player.onended = () => setAudioStatus("");
      player.onerror = () => setAudioStatus("Audio could not be played. The reply is available below.");
      await player.play();
      setAudioStatus("Playing audio…");
    } catch {
      setAudioStatus("Audio is unavailable. The reply text is still visible.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="workspace-grid">
      <section className="card">
        <h2>{pending && !editing ? "Respond to review" : "Review your transcript"}</h2>
        {closed ? <p>{lastReply?.replyText}</p> : <form onSubmit={send}>
          {props.intake && editing && <label>Detail to correct
            <select value={field} disabled={disabled} onChange={(event) => {
              const next = event.target.value as IntakeField;
              setField(next);
              setTranscription(undefined);
              setText(next === "reason" ? draft?.reason ?? "" : next === "onset" ? draft?.onset ?? ""
                : next === "details" ? draft?.details.join("\n") ?? "" : "");
            }}>
              {(["reason", "onset", "details", "prior"] as const).map((value) =>
                <option value={value} key={value}>{labels[value]}</option>)}
            </select>
          </label>}
          {props.intake && !exchanges.length && <p lang={locale}>{labels.askReason}</p>}
          {consultation ? <>
            <p role="status">Speaking turn: {activeSpeaker === "patient" ? "Patient" : "Clinician"} · {languages[inputLocale]}</p>
            <label>Speaker for typed turn
              <select value={activeSpeaker} disabled={disabled || Boolean(pending || correctsResponseId)} onChange={(event) => {
                setSpeaker(event.target.value as Speaker);
                setText("");
                setTranscription(undefined);
              }}>
                <option value="patient">Patient</option><option value="clinician">Clinician</option>
              </select>
            </label>
          </> : <label>Speaking language
            <select value={locale} disabled={disabled || Boolean(pending) || (props.intake && exchanges.length > 0)} onChange={(event) => setLocale(event.target.value as Locale)}>
              {Object.entries(languages).map(([code, name]) => <option key={code} value={code}>{name}</option>)}
            </select>
          </label>}
          {!props.intake && !props.followUp && !props.personalRecords && !props.staffMode && !pending && <label>Translate reply to
            <select value={targetLocale} disabled={disabled} onChange={(event) => setTargetLocale(event.target.value as Locale | "")}>
              <option value="">Same language</option>
              {Object.entries(languages).filter(([code]) => code !== locale).map(([code, name]) => <option key={code} value={code}>{name}</option>)}
            </select>
          </label>}
          {props.microphoneAvailable
            ? consultation ? <div className="voice-actions">
                {(["patient", "clinician"] as const).map((value) => <button key={value} type="button" className="secondary"
                  disabled={!hydrated || busy || Boolean((pending || correctsResponseId || recording) && value !== activeSpeaker)}
                  aria-pressed={recording && activeSpeaker === value} onClick={() => {
                    if (recording) capture.current?.stop();
                    else {
                      if (speaker !== value) {
                        setText("");
                        setTranscription(undefined);
                      }
                      setSpeaker(value);
                      void startRecording(speakerLocale(value));
                    }
                  }}>{recording && activeSpeaker === value ? "Stop recording" : value === "patient" ? "Patient push-to-talk" : "Clinician push-to-talk"}</button>)}
              </div> : <button type="button" className="secondary" disabled={!hydrated || busy} aria-pressed={recording}
                onClick={() => recording ? capture.current?.stop() : void startRecording()}>
                {recording ? "Stop recording" : "Start recording"}
              </button>
            : <p>In-app recording is unavailable. Type or use your dictation app in the transcript field.</p>}
          {micStatus && <p role="status">{micStatus}</p>}
          {transcription && <details><summary>Generated transcript</summary><p>{transcription.generatedText}</p></details>}
          <label>Editable transcript
            <textarea rows={4} maxLength={1500} value={text} lang={inputLocale} required
              disabled={disabled} onChange={(event) => setText(event.target.value)} />
          </label>
          <button disabled={disabled || !text.trim()}>
            {editing ? "Review revision" : pending ? "Send spoken or typed decision" : prompt ? "Send answer" : search ? "Search records" : consultation ? "Review source before translating" : props.followUp || props.personalRecords ? "Send request" : "Send reviewed text"}
          </button>
          {appointmentId && <button type="button" className="secondary" disabled={disabled || Boolean(pending)} onClick={() => {
            setAppointmentId(undefined);
            setText("");
          }}>Clear selected appointment</button>}
          {correctsResponseId && <button type="button" className="secondary" disabled={disabled} onClick={() => {
            setCorrectsResponseId(undefined);
            setText("");
            setTranscription(undefined);
          }}>Cancel correction</button>}
          {error && <p className="error" role="alert">{error}</p>}
        </form>}
        {props.personalRecords && <div className="voice-actions">
          <button type="button" className="secondary" disabled={disabled || Boolean(pending)}
            onClick={() => void submit("turns", { reviewedText: "Read my latest prescription", locale })}>Latest prescription</button>
          <button type="button" className="secondary" disabled={disabled || Boolean(pending)}
            onClick={() => void submit("turns", { reviewedText: "Show this visit's report", locale })}>This visit’s report</button>
        </div>}
        {props.followUp && <>
          <div className="voice-actions">
            {!props.caregiver && <button type="button" className="secondary" disabled={disabled || Boolean(pending)}
              onClick={() => void submit("turns", { reviewedText: "Read my visit instructions", locale })}>Show visit recap</button>}
            <button type="button" className="secondary" disabled={disabled || Boolean(pending)}
              onClick={() => void submit("turns", { reviewedText: "Book a follow-up appointment", locale })}>Find follow-up appointments</button>
          </div>
          <h3>Upcoming appointments</h3>
          {appointments.length === 0 && <p>No upcoming appointments.</p>}
          <ul className="item-list">
            {appointments.map(({ id, slot }) => <li key={id}>
              <p>{slotLabel(slot, locale)}</p>
              <p>Reference {id}</p>
              <div className="voice-actions">
                <button type="button" className="secondary" disabled={disabled || Boolean(pending)} onClick={() => {
                  setAppointmentId(id);
                  setText("Reschedule my appointment");
                  setTranscription(undefined);
                }}>Reschedule</button>
                <button type="button" className="secondary" disabled={disabled || Boolean(pending)}
                  onClick={() => void submit("turns", { reviewedText: "Cancel my appointment", appointmentId: id, locale })}>Cancel appointment</button>
              </div>
            </li>)}
          </ul>
        </>}
      </section>
      <section className="card" aria-label={consultation ? "Consultation turns" : search || props.personalRecords ? "Record results" : props.followUp ? "Visit follow-up" : "Practice replies"}>
        <h2>{consultation ? "Consultation turns" : search ? "Record results" : props.intake ? "Intake conversation" : props.followUp ? "Visit follow-up" : "Practice replies"}</h2>
        {exchanges.length === 0 && <p>Send a reviewed turn to see the reply here.</p>}
        {consultation ? <ConsultationHistory exchanges={exchanges} disabled={disabled || Boolean(pending)}
          replay={(responseId, sentence) => void replay(responseId, sentence)} correct={({ reply }) => {
            const turn = reply.consultation!;
            setSpeaker(turn.speaker);
            setCorrectsResponseId(reply.responseId);
            setText(turn.originalText);
            setTranscription(undefined);
          }} /> : <ol className="item-list">
          {exchanges.map(({ requestId, reviewedText, generatedText, reply }) => <li key={requestId}>
            {reviewedText && <p><strong>Reviewed text</strong> {reviewedText}</p>}
            {generatedText && <details><summary>Generated transcript</summary><p>{generatedText}</p></details>}
            <p className="review-text" lang={reply.locale}><strong>Reply</strong> {reply.replyText}</p>
            {reply.recap && <div className="recap-result">
              <h3>Clinician-approved visit recap</h3>
              <Link href={{ pathname: "/patient", query: { encounterId: reply.recap.encounterId } }}>
                Source visit · {formatDate(new Date(reply.recap.encounterDate))}
              </Link>
              <p lang={reply.recap.locale} className="review-text">{recapText(reply.recap, reply.recap.part)}</p>
              <div className="voice-actions">
                {([["full", "Play full recap"], ["follow-up", "Play follow-up date"], ["contact", "Play clinic contact"]] as const)
                  .map(([part, label]) => <button key={part} type="button" className="secondary" disabled={disabled}
                    onClick={() => void replay(reply.responseId, undefined, part)}>{label}</button>)}
              </div>
            </div>}
          </li>)}
        </ol>}
        {(props.followUp || props.personalRecords) && lastReply?.careOptions?.length ? <ol className="item-list">
          {lastReply.careOptions.map(({ id, label }, index) => <li key={id}>
            <button type="button" className="secondary" disabled={disabled}
              onClick={() => decide("choose", id)}>{index + 1}. {label}</button>
          </li>)}
        </ol> : null}
        {props.personalRecords && lastReply?.sourceRefs.length ? <ul className="item-list">
          {lastReply.sourceRefs.map((source) => <li key={source.id}>
            <Link href={`/documents/${source.id}`}>{source.title}</Link>
            <span>{source.date}{source.status === "pending" && " · Pending"}</span>
          </li>)}
        </ul> : null}
        {props.personalRecords && lastReply?.canSetReminder && <button type="button" className="secondary" disabled={disabled || Boolean(pending)}
          onClick={() => void submit("turns", { reviewedText: "Set a reminder", locale })}>Review reminder schedule</button>}
        {search && lastReply?.sourceRefs.length ? <ol className="item-list">
          {lastReply.sourceRefs.map((source, index) => <li key={source.id}>
            {lastReply.openedSourceId === source.id
              ? <Link href={`/documents/${source.id}`}>{source.title}</Link>
              : <button type="button" className="secondary" disabled={disabled} onClick={() => decide("select", source.id)}>
                {index + 1}. {source.title}</button>}
            <span>{source.date}{source.status === "pending" && " · Pending"}</span>
          </li>)}
        </ol> : null}
        {!consultation && lastReply && <button type="button" className="secondary" disabled={disabled} onClick={() => void replay()}>Replay latest reply</button>}
        {audioStatus && <p role="status">{audioStatus}</p>}
        {pending && <div className="voice-actions" aria-label="Pending review decision">
          <span>Review {pending.revision}</span>
          {pending.kind === "review" && <button type="button" disabled={disabled} onClick={() => decide("confirm")}>{consultation ? "Confirm and translate" : props.intake ? "Confirm and send" : props.followUp ? "Confirm appointment change" : lastReply?.recordAction === "reminder" ? "Confirm reminder" : lastReply?.recordAction === "question" ? "Send to care team" : "Confirm"}</button>}
          {lastReply?.recordAction !== "reminder" && <button type="button" className="secondary" disabled={disabled} onClick={() => {
            setEditing(true);
            setField("onset");
            setTranscription(undefined);
            setText(props.intake ? draft?.onset ?? "" : props.followUp ? "" : pending.readbackText);
          }}>
            {lastReply?.clarificationChoices?.find(({ decision }) => decision === "edit")?.label ?? "Edit"}
          </button>}
          <button type="button" className="secondary" disabled={disabled} onClick={() => decide("cancel")}>
            {consultation ? "Staff take over" : lastReply?.clarificationChoices?.find(({ decision }) => decision === "cancel")?.label ?? (props.followUp ? "Discard request" : "Cancel")}
          </button>
        </div>}
      </section>
    </div>
  );
}
