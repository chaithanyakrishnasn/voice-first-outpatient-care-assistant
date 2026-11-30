import { getUi } from "../../ui-server";
import { notFound, redirect } from "next/navigation";
import { patientAppointments } from "../../../lib/care/appointments";
import { personalRecords as listPersonalRecords } from "../../../lib/records/service";
import { visitRecapForPatient } from "../../../lib/care/recaps";
import { isPatientActor } from "../../../lib/care/access";
import { isStaff } from "../../../lib/data";
import { currentActor } from "../../../lib/session";
import { idSchema, type RecordedExchange } from "../../../lib/voice/contracts";
import { ConversationError, readConversation, requireConversation } from "../../../lib/voice/conversations";
import { preferredLocale } from "../../../lib/locales";
import { wisprAvailable } from "../../../lib/voice/providers";
import { getWorkspace } from "../../../lib/workspace";
import { formatDate } from "../../../lib/format";
import { BackLink, ContextBar, PageHeader } from "../_components/ui";
import RecordBrowser from "./record-browser";
import VoicePractice from "./voice-practice";

type Query = { surface?: string; conversationId?: string; patientId?: string; encounterId?: string };

export default async function VoicePracticePage({ searchParams }: { searchParams: Promise<Query> }) {
  const { t, locale: uiLocale } = await getUi();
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
  let readOnly = false;
  let exchanges: RecordedExchange[] = [];
  if (conversationId) {
    if (!idSchema.safeParse(conversationId).success) notFound();
    try {
      const conversation = await requireConversation(actor, conversationId);
      if ((conversation.surface ?? "practice") !== (staffMode ?? (personalRecords ? "personal-records" : followUp ? "follow-up" : intake ? "intake" : "practice"))) notFound();
      if ((conversation.patientId ?? undefined) !== patientId || (conversation.encounterId ?? undefined) !== encounterId) notFound();
      const saved = await readConversation(conversation);
      exchanges = saved.exchanges;
      readOnly = saved.archived;
      const savedLocale = intake && exchanges[0] ? exchanges[0].reply.locale : conversation.locale;
      locale = preferredLocale(savedLocale) ?? actor.locale;
    } catch (error) {
      if (error instanceof ConversationError && error.status === 404) notFound();
      throw error;
    }
  }

  const scope = isPatientActor(actor.role) && patientId && encounterId
    ? { actorId: actor._id, actorRole: actor.role, patientId, encounterId } : undefined;
  const records = personalRecords && scope ? await listPersonalRecords(scope) : null;
  const recap = followUp && scope ? await visitRecapForPatient(scope) : undefined;
  const caregiver = actor.role === "caregiver";

  const title = staffMode === "consultation" ? t("Consultation translation") : staffMode === "record-search" ? t("Patient record voice search")
    : personalRecords ? t("Records and prescriptions") : followUp ? t("Visit recap and appointments") : intake ? t("Visit check-in") : t("Voice practice");
  const eyebrow = staffMode ? t("Staff tools") : intake ? t("Check-in") : followUp ? t("Follow-up") : personalRecords ? t("Records") : t("Help");
  const lede = staffMode === "consultation" ? t("Each speaker reviews their words before translation. Play the result in the other person’s language.")
    : staffMode === "record-search" ? t("Ask for a report, note or prescription in this patient’s record. Choose when several records match.")
    : personalRecords ? t("Ask about your records and prescriptions, or browse them all. Questions go to your care team only after you confirm.")
    : followUp ? t("Read your clinician’s approved instructions, and book, move or cancel a follow-up appointment.")
    : intake ? t(caregiver ? "Describe what you observed. The care team will see you as the reporter."
      : "Tell us why you’re visiting. You can review and correct the details before sending them to your care team.")
    : t("Try a fictional example and review what WisprBot understood. Practice reviews are saved in this conversation.");
  const patient = workspace?.selectedPatient;
  const visit = workspace?.selectedEncounter;

  return (
    <>
      <BackLink href={{ pathname: `/${actor.role}`, query: { patientId, encounterId } }}>{t("Back to workspace")}</BackLink>
      <PageHeader eyebrow={eyebrow} title={title} lede={lede} />
      {patient && visit && <ContextBar name={patient.name} meta={<>
        {caregiver && <>{t("Acting for {patient} · Caregiver {caregiver}").replace("{patient}", () => patient.name).replace("{caregiver}", () => actor.name)}{" · "}</>}
        {visit.reason}{" · "}{formatDate(visit.date, uiLocale)}
      </>} />}
      <VoicePractice key={`${surface}/${patientId}/${encounterId}/${conversationId}`} initialRecap={recap}
        records={records && <RecordBrowser records={records.documents.map(({ _id, title, type, date, status, encounterId }) =>
          ({ id: _id, title, type, date: date.toISOString(), status, encounterId }))}
          visits={records.encounters.map(({ _id, reason, date }) => ({ id: _id, reason, date: date.toISOString() }))} />}
        personalRecords={personalRecords} followUp={followUp} initialAppointments={followUp && patientId ? await patientAppointments(patientId) : []}
        intake={intake} caregiver={caregiver} staffMode={staffMode} staffLocale={actor.locale} patientLocale={preferredLocale(patient?.locale)}
        restartHref={readOnly ? { pathname: "/voice", query: { surface, patientId, encounterId } } : undefined}
        initialConversationId={conversationId} patientId={patientId} encounterId={encounterId}
        initialLocale={locale} initialExchanges={exchanges} microphoneAvailable={wisprAvailable()} />
    </>
  );
}
