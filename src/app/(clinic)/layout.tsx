import Link from "next/link";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { currentActor } from "../../lib/session";
import SignOut from "./sign-out";

export default async function ClinicLayout({ children }: { children: ReactNode }) {
  const actor = await currentActor();
  if (!actor) redirect("/login");

  return (
    <>
      <header className="topbar">
        <div className="frame topbar-inner">
          <Link href={`/${actor.role}`} className="brand"><span className="brand-mark" aria-hidden="true">W</span>WisprBot</Link>
          <div className="account"><span>{actor.name}</span><SignOut /></div>
        </div>
      </header>
      <main className="frame workspace">{children}</main>
    </>
  );
}
