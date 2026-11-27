import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";
import { UiLanguage } from "./ui-language";
import { getUi } from "./ui-server";

export const metadata: Metadata = {
  title: "WisprBot | Clinic workspace",
  description: "WisprBot clinic workspaces for patients, caregivers, and staff.",
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  const { locale } = await getUi();
  return <html lang={locale}><body><UiLanguage locale={locale}>{children}</UiLanguage></body></html>;
}
