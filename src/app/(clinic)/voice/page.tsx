import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { patientAppointments } from "../../../lib/care/appointments";
import { isPatientActor } from "../../../lib/care/access";
import { isStaff } from "../../../lib/data";
import { currentActor } from "../../../lib/session";
import { idSchema } from "../../../lib/voice/contracts";
import { conversationHistory, ConversationError, requireConversation } from "../../../lib/voice/conversations";
import { wisprAvailable } from "../../../lib/voice/providers";
import { getWorkspace } from "../../../lib/workspace";
import VoicePractice from "./voice-practice";

type Query = { surface?: string; conversationId?: string; patientId?: string; encounterId?: string };

export default async function VoicePracticePage({ searchParams }: { searchParams: Promise<Query> }) {
  const actor = await currentActor();
  if (!actor) redirect("/login");
  const { conversationId, patientId, encounterId, surface } = await searchParams;
  const intake = surface === "intake";
  const followUp = surface === "follow-up";
  const personalRecords = surface === "personal-records";
  const staffMode = surface === "consultation" || surface === "record-search" ? surface : undefined;
  if (staffMode && (!isStaff(actor) || !patientId || !encounterId)) notFound();
  const workspace = patientId || encounterId ? await getWorkspace(actor, patientId, encounterId) : undefined;
  if ((patientId || encounterId) && !workspace) notFound();
  if (staffMode && !workspace?.selectedPatient) notFound();
  if (intake || followUp || personalRecords) {
    const permission = intake ? "intake" : followUp ? "booking" : "records";
    if (!isPatientActor(actor.role) || !patientId || !encounterId || !workspace?.patientScopes.includes(permission)) notFound();
  }

  let locale = actor.locale;
  let exchanges: Awaited<ReturnType<typeof conversationHistory>> = [];
  if (conversationId) {
    if (!idSchema.safeParse(conversationId).success) notFound();
    try {
      const conversation = await requireConversation(actor, conversationId);
      if ((conversation.surface ?? "practice") !== (staffMode ?? (personalRecords ? "personal-records" : followUp ? "follow-up" : intake ? "intake" : "practice"))) notFound();
      if ((conversation.patientId ?? undefined) !== patientId || (conversation.encounterId ?? undefined) !== encounterId) notFound();
      locale = conversation.locale;
      exchanges = await conversationHistory(conversation);
      if (intake && exchanges[0]) locale = exchanges[0].reply.locale;
    } catch (error) {
      if (error instanceof ConversationError && error.status === 404) notFound();
      throw error;
    }
  }

  return (
    <>
      <Link href={{ pathname: `/${actor.role}`, query: { patientId, encounterId } }}>Back to workspace</Link>
      <h1>{staffMode === "consultation" ? "Consultation translation" : staffMode === "record-search" ? "Patient record voice search" : personalRecords ? "Records and prescriptions" : followUp ? "Visit recap and appointments" : intake ? "Visit check-in" : "Voice practice"}</h1>
      {staffMode && <p>{workspace?.selectedPatient?.name} · {workspace?.selectedEncounter?.reason}</p>}
      {(intake || followUp || personalRecords) && actor.role === "caregiver" &&
        <p>Acting for {workspace?.selectedPatient?.name} · Caregiver {actor.name}</p>}
      {!staffMode && !followUp && !personalRecords && <p>{intake ? actor.role === "caregiver" ? "Describe what you observed. The care team will see you as the reporter." : "Tell us why you’re visiting. You can review and correct the details before sending them to your care team."
        : "Try a fictional example and review what WisprBot understood. Practice reviews are saved in this conversation."}</p>}
      <VoicePractice key={`${surface}/${patientId}/${encounterId}/${conversationId}`}
        personalRecords={personalRecords} followUp={followUp} initialAppointments={followUp && patientId ? await patientAppointments(patientId) : []}
        intake={intake} caregiver={actor.role === "caregiver"} staffMode={staffMode} staffLocale={actor.locale} patientLocale={workspace?.selectedPatient?.locale} initialConversationId={conversationId} patientId={patientId} encounterId={encounterId}
        initialLocale={locale} initialExchanges={exchanges} microphoneAvailable={wisprAvailable()} />
    </>
  );
}
