"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import type { Role } from "../../../lib/data";
import { useUi } from "../../ui-language";

const homeLabels: Record<Role, string> = {
  patient: "Home", caregiver: "Patients", nurse: "Encounters", clinician: "Encounters",
};

export default function PrimaryNav({ role }: { role: Role }) {
  const { t } = useUi();
  const pathname = usePathname();
  const surface = useSearchParams().get("surface");
  const home = `/${role}`;
  const onPractice = pathname === "/voice" && !surface;
  return <nav className="primary-nav" aria-label={t("Primary")}>
    <Link href={home} aria-current={pathname === home ? "page" : undefined}>{t(homeLabels[role])}</Link>
    <Link href="/voice" aria-current={onPractice ? "page" : undefined}>{t("Voice practice")}</Link>
  </nav>;
}
