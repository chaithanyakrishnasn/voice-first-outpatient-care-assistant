import { getUi } from "../ui-server";
import { LanguageSelector } from "../ui-language";
import { ThemeSelector } from "../ui-theme";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { currentActor } from "../../lib/session";
import PrimaryNav from "./_components/primary-nav";
import SignOut from "./sign-out";

const roleLabels = { patient: "Patient", caregiver: "Caregiver", nurse: "Nurse", clinician: "Clinician" } as const;

export default async function ClinicLayout({ children }: { children: ReactNode }) {
  const { t } = await getUi();
  const actor = await currentActor();
  if (!actor) redirect("/login");

  return (
    <>
      <a className="skip-link" href="#main-content">{t("Skip to main content")}</a>
      <header className="topbar">
        <div className="frame topbar-inner">
          <div className="topbar-start">
            <Link href={`/${actor.role}`} className="brand"><span className="brand-mark" aria-hidden="true">W</span>WisprBot</Link>
            <span className="role-badge">{t(roleLabels[actor.role])}</span>
          </div>
          <Suspense><PrimaryNav role={actor.role} /></Suspense>
          <div className="account">
            <span className="account-name">{actor.name}</span>
            <LanguageSelector />
            <ThemeSelector />
            <SignOut />
          </div>
        </div>
      </header>
      <main id="main-content" tabIndex={-1} className="frame workspace">{children}</main>
    </>
  );
}
