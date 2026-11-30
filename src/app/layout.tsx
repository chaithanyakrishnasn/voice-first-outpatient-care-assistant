import type { Metadata } from "next";
import { cookies } from "next/headers";
import type { ReactNode } from "react";
import "./globals.css";
import { UiLanguage } from "./ui-language";
import { getUi } from "./ui-server";
import { UiTheme } from "./ui-theme";
import { uiThemeCookie, uiThemes } from "../lib/ui-theme";

export const metadata: Metadata = {
  title: "WisprBot | Clinic workspace",
  description: "WisprBot clinic workspaces for patients, caregivers, and staff.",
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  const [{ locale }, cookieStore] = await Promise.all([getUi(), cookies()]);
  const preference = cookieStore.get(uiThemeCookie)?.value;
  const theme = uiThemes.find((value) => value === preference) ?? "light";

  return (
    <html lang={locale} data-theme={theme}>
      <body><UiLanguage locale={locale}><UiTheme initialTheme={theme}>{children}</UiTheme></UiLanguage></body>
    </html>
  );
}
