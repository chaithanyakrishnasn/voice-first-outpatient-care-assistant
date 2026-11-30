"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import type { ExistingAppointment, RecapPart, RecapView } from "../../../lib/care/types";
import type { Locale } from "../../../lib/data";
import type { IntakeField } from "../../../lib/intake/draft";
import { useClientReady } from "../../../lib/use-client-ready";
import { maxAudioSeconds, type RecordedExchange, type Speaker } from "../../../lib/voice/contracts";
import { convertRecording } from "../../../lib/voice/wav";

class RequestError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

async function post(path: string, body: object | FormData) {
  const response = await fetch(path, body instanceof FormData ? { method: "POST", body } : {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
  if (!response.ok) {
    const result = await response.json().catch(() => null);
    throw new RequestError(result?.error ?? "Request failed. Try again.", response.status);
  }
  return response;
}

export interface ConversationProps {
  intake: boolean;
  followUp: boolean;
  personalRecords: boolean;
  caregiver: boolean;
  initialRecap?: RecapView;
  initialAppointments: ExistingAppointment[];
  staffMode?: "consultation" | "record-search";
  staffLocale: Locale;
  patientLocale?: Locale;
  initialConversationId?: string;
  initialLocale: Locale;
  initialExchanges: RecordedExchange[];
  readOnly?: boolean;
  patientId?: string;
  encounterId?: string;
  microphoneAvailable: boolean;
}

// Owns the conversation state machine: creating the conversation, capture and
// transcription, turn and decision submission with idempotent retries, refresh
// after conflicts, and playback. Components only render what it returns.
export function useConversation(props: ConversationProps) {
  const hydrated = useClientReady();
  const consultation = props.staffMode === "consultation";
  const search = props.staffMode === "record-search";
  const [speaker, setSpeaker] = useState<Speaker>("clinician");
  const [correctsResponseId, setCorrectsResponseId] = useState<string>();
  const [visitRecap, setVisitRecap] = useState(props.initialRecap);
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
  const reviewHeading = useRef<HTMLHeadingElement>(null);
  const transcript = useRef<HTMLTextAreaElement>(null);
  const [needsRefresh, setNeedsRefresh] = useState(false);
  const capture = useRef<MediaRecorder | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const timeout = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const disposed = useRef(false);
  const audio = useRef<{ player: HTMLAudioElement; url: string } | undefined>(undefined);
  const retry = useRef<{ signature: string; requestId: string } | undefined>(undefined);
  const lastReply = exchanges.at(-1)?.reply;
  const pending = props.readOnly ? undefined : lastReply?.pendingDecision;
  const activeSpeaker = pending && consultation ? lastReply?.consultation?.speaker ?? speaker : speaker;
  const speakerLocale = (value: Speaker) => value === "patient" ? props.patientLocale ?? "hi-IN" : props.staffLocale;
  const inputLocale = consultation ? speakerLocale(activeSpeaker) : locale;
  const disabled = !hydrated || busy || recording;
  const closed = lastReply?.submittedIntakeId || lastReply?.intakeCancelled;
  const draft = exchanges.at(-1)?.intake;
  const prompt = exchanges.at(-1)?.intakePrompt;
  const stepVisible = !props.readOnly && Boolean(pending || prompt || lastReply?.appointmentResult || lastReply?.appointmentConflict || closed);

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

  function stopRecording() {
    capture.current?.stop();
  }

  async function refreshConversation(conversationId: string) {
    const response = await fetch(`/api/conversations/${conversationId}`, { cache: "no-store" });
    if (!response.ok) throw new Error("The conversation could not be refreshed. Retry or reload the page.");
    const result = await response.json() as { exchanges: RecordedExchange[]; appointments?: ExistingAppointment[]; visitRecap?: RecapView };
    setExchanges(result.exchanges);
    setVisitRecap(result.visitRecap);
    if (result.appointments) setAppointments(result.appointments);
  }

  async function refreshReview() {
    if (!id) return;
    setBusy(true);
    try {
      await refreshConversation(id);
      setNeedsRefresh(false);
      setEditing(false);
      setError("");
    } catch (error) {
      setError(error instanceof Error ? error.message : "Request failed. Try again.");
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
      await refreshConversation(conversationId);
      setNeedsRefresh(false);
      requestAnimationFrame(() => reviewHeading.current?.focus());
      setAppointmentId(undefined);
      retry.current = undefined;
      setText("");
      setTranscription(undefined);
      setEditing(false);
      setCorrectsResponseId(undefined);
      setMicStatus("");
    } catch (error) {
      if (error instanceof RequestError && error.status === 409) setNeedsRefresh(true);
      setError(error instanceof Error ? error.message : "Request failed. Try again.");
    } finally {
      setBusy(false);
    }
  }

  function decide(decision: "confirm" | "edit" | "cancel" | "select" | "choose", optionId?: string) {
    if (!pending || needsRefresh || (decision === "confirm" && !pending.readbackText.trim())) return;
    void submit("decisions", {
      decision, decisionId: pending.decisionId, revision: pending.revision, ...(decision === "choose" ? { optionId } : { sourceId: optionId }),
      ...(decision === "edit" ? { reviewedText: text.trim(), transcriptionId: transcription?.transcriptionId, ...(props.intake ? { field } : {}) } : {}),
    });
  }

  function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!text.trim() || needsRefresh) return;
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

  function quickTurn(reviewedText: string, extra: object = {}) {
    void submit("turns", { reviewedText, locale, ...extra });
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

  function focusTranscript() {
    requestAnimationFrame(() => transcript.current?.focus());
  }

  const conversation = {
    hydrated, consultation, search, speaker, setSpeaker, correctsResponseId, setCorrectsResponseId,
    visitRecap, appointments, appointmentId, setAppointmentId, locale, setLocale, targetLocale, setTargetLocale,
    exchanges, text, setText, transcription, setTranscription, editing, setEditing, field, setField,
    busy, micStatus, recording, error, audioStatus, needsRefresh,
    lastReply, pending, activeSpeaker, speakerLocale, inputLocale, disabled, closed, draft, prompt, stepVisible,
    startRecording, stopRecording, refreshReview, decide, send, quickTurn, replay, focusTranscript,
  };
  // Refs stay outside the shared object so render code never reads them.
  return { conversation, headingRef: reviewHeading, transcriptRef: transcript };
}

export type Conversation = ReturnType<typeof useConversation>["conversation"];
