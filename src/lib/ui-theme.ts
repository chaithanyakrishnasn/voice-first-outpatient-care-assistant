export const uiThemeCookie = "wisprbot_ui_theme";
export const uiThemes = ["light", "dark", "system"] as const;
export type Theme = typeof uiThemes[number];
