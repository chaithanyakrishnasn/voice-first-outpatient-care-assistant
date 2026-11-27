"use client";

import { useClientReady } from "../lib/use-client-ready";
import { createContext, useContext, type ReactNode } from "react";
import type { Locale } from "../lib/data";
import { translate, uiLocaleCookie, uiLocales } from "../lib/ui-copy";

const Language = createContext<Locale>("en-IN");
const names = { "en-IN": "Indian English", "te-IN": "తెలుగు", "ml-IN": "മലയാളം" };

export function UiLanguage({ locale, children }: { locale: Locale; children: ReactNode }) {
  return <Language.Provider value={locale}>{children}</Language.Provider>;
}

export function useUi() {
  const locale = useContext(Language);
  return { locale, t: (text: string) => translate(locale, text) };
}

export function LanguageSelector() {
  const { locale, t } = useUi();
  const ready = useClientReady();
  const label = t("Interface language");
  return <div className="interface-language">
    <select aria-label={label} value={locale} disabled={!ready} onChange={(event) => {
      const value = uiLocales.find((option) => option === event.target.value);
      if (!value) return;
      document.cookie = `${uiLocaleCookie}=${value}; Path=/; Max-Age=31536000; SameSite=Lax${window.location.protocol === "https:" ? "; Secure" : ""}`;
      window.location.reload();
    }}>
      {uiLocales.map((value) => <option key={value} value={value} lang={value}>{names[value]}</option>)}
    </select>
  </div>;
}
