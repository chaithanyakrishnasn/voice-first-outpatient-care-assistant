import { cookies } from "next/headers";
import { cache } from "react";
import { currentActor } from "../lib/session";
import { preferredLocale } from "../lib/locales";
import { translate, uiLocaleCookie } from "../lib/ui-copy";

export const getUi = cache(async () => {
  const preference = (await cookies()).get(uiLocaleCookie)?.value;
  const locale = preferredLocale(preference) ?? (await currentActor())?.locale ?? "en-IN";
  return { locale, t: (text: string) => translate(locale, text) };
});
