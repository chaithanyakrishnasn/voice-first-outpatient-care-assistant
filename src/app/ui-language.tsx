"use client";

import { useClientReady } from "../lib/use-client-ready";
import { createContext, useContext, type ReactNode } from "react";
import type { Locale } from "../lib/data";
import { translate, uiLocaleCookie, uiLocales } from "../lib/ui-copy";
import { PreferencePicker } from "./preference-picker";

const Language = createContext<Locale>("en-IN");
const names = { "en-IN": "Indian English", "hi-IN": "हिन्दी", "kn-IN": "ಕನ್ನಡ" } satisfies Record<Locale, string>;

export function UiLanguage({ locale, children }: { locale: Locale; children: ReactNode }) {
  return <Language.Provider value={locale}>{children}</Language.Provider>;
}

export function useUi() {
  const locale = useContext(Language);
  return { locale, t: (text: string) => translate(locale, text) };
}

export function LanguageSelector({ iconOnly = false }: { iconOnly?: boolean }) {
  const { locale, t } = useUi();
  const ready = useClientReady();
  const label = t("Interface language");
  function changeLanguage(value: Locale) {
    document.cookie = `${uiLocaleCookie}=${value}; Path=/; Max-Age=31536000; SameSite=Lax${window.location.protocol === "https:" ? "; Secure" : ""}`;
    window.location.reload();
  }

  if (iconOnly) return (
    <PreferencePicker label={label} values={uiLocales} selected={locale} onSelect={changeLanguage}
      optionLabel={(value) => names[value]} optionLanguage={(value) => value} icon={
        <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none"
          stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="12" r="9" />
          <ellipse cx="12" cy="12" rx="4" ry="9" />
          <path d="M3 12h18" />
        </svg>
      } />
  );

  return <div className="interface-language">
    <select aria-label={label} value={locale} disabled={!ready} onChange={(event) => {
      const value = uiLocales.find((option) => option === event.target.value);
      if (value) changeLanguage(value);
    }}>
      {uiLocales.map((value) => <option key={value} value={value} lang={value}>{names[value]}</option>)}
    </select>
  </div>;
}
