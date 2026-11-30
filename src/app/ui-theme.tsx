"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import { uiThemeCookie, uiThemes, type Theme } from "../lib/ui-theme";
import { PreferencePicker } from "./preference-picker";
import { useUi } from "./ui-language";

const ThemeContext = createContext<{ theme: Theme; changeTheme: (theme: Theme) => void }>({
  theme: "light",
  changeTheme: () => {},
});

const labels: Record<Theme, string> = { light: "Light", dark: "Dark", system: "System" };

export function UiTheme({ initialTheme, children }: { initialTheme: Theme; children: ReactNode }) {
  const [theme, setTheme] = useState(initialTheme);
  function changeTheme(value: Theme) {
    document.documentElement.dataset.theme = value;
    document.cookie = `${uiThemeCookie}=${value}; Path=/; Max-Age=31536000; SameSite=Lax${window.location.protocol === "https:" ? "; Secure" : ""}`;
    setTheme(value);
  }
  return <ThemeContext.Provider value={{ theme, changeTheme }}>{children}</ThemeContext.Provider>;
}

export function ThemeSelector() {
  const { t } = useUi();
  const { theme, changeTheme } = useContext(ThemeContext);

  return (
    <PreferencePicker label={t("Theme")} values={uiThemes} selected={theme} onSelect={changeTheme}
      optionLabel={(value) => t(labels[value])} icon={
        <svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none"
          stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
          {theme === "light" && <><circle cx="12" cy="12" r="4" /><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.4 1.4m11.2 11.2L19 19M19 5l-1.4 1.4M6.4 17.6 5 19" /></>}
          {theme === "dark" && <path d="M21 13a9 9 0 1 1-10-10 7 7 0 0 0 10 10Z" />}
          {theme === "system" && <><rect x="3" y="4" width="18" height="13" rx="2" /><path d="M12 17v4m-4 0h8" /></>}
        </svg>
      } />
  );
}
