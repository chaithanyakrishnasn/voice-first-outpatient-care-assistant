import { cookies } from "next/headers";
import { cache } from "react";
import { currentActor } from "../lib/session";
import { translate, uiLocaleCookie, uiLocales } from "../lib/ui-copy";

export const getUi = cache(async () => {
  const preference = (await cookies()).get(uiLocaleCookie)?.value;
  const locale = uiLocales.find((value) => value === preference) ?? (await currentActor())?.locale ?? "en-IN";
  return { locale, t: (text: string) => translate(locale, text) };
});
