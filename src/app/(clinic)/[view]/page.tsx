import { notFound, redirect } from "next/navigation";
import { currentActor } from "../../../lib/session";
import { getWorkspace } from "../../../lib/workspace";
import CaregiverWorkspace from "./caregiver-workspace";
import PatientPortal from "./patient-portal";
import StaffWorkspace from "./staff-workspace";

type WorkspaceProps = {
  params: Promise<{ view: string }>;
  searchParams: Promise<{ patientId?: string | string[]; encounterId?: string | string[] }>;
};

export default async function WorkspacePage({ params, searchParams }: WorkspaceProps) {
  const actor = await currentActor();
  if (!actor) redirect("/login");
  const { view } = await params;
  if (view !== actor.role) notFound();
  const { patientId, encounterId } = await searchParams;
  if (Array.isArray(patientId) || Array.isArray(encounterId)) notFound();
  const workspace = await getWorkspace(actor, patientId, encounterId, { recentPatientRecords: actor.role === "patient" });
  if (!workspace) notFound();
  if (actor.role === "patient") return <PatientPortal actor={actor} workspace={workspace} />;
  if (actor.role === "caregiver") return <CaregiverWorkspace actor={actor} workspace={workspace} />;
  return <StaffWorkspace actor={actor} workspace={workspace} />;
}
