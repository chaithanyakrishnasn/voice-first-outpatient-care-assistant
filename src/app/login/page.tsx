import { getUi } from "../ui-server";
import { LanguageSelector } from "../ui-language";
import { redirect } from "next/navigation";
import { currentActor } from "../../lib/session";
import LoginForm from "./login-form";

const features = [
  ["1", "Check in by voice in Telugu, Malayalam or Indian English, and review every detail before it is sent."],
  ["2", "Care teams see confirmed details with the original wording and a source for every record."],
  ["3", "Read approved visit recaps, book follow-ups and send questions to your care team."],
] as const;

export default async function LoginPage() {
  const { t } = await getUi();
  const actor = await currentActor();
  if (actor) redirect(`/${actor.role}`);

  return (
    <div className="login-page">
      <aside className="login-brand-panel" aria-label="WisprBot">
        <div className="brand"><span className="brand-mark" aria-hidden="true">W</span>WisprBot</div>
        <h2>{t("A voice-first assistant for your clinic visit.")}</h2>
        <ul className="login-features">
          {features.map(([step, text]) => <li key={step}><span>{step}</span><span>{t(text)}</span></li>)}
        </ul>
      </aside>
      <main className="login">
        <div className="login-top">
          <div className="brand"><span className="brand-mark" aria-hidden="true">W</span>WisprBot</div>
          <LanguageSelector />
        </div>
        <section className="card login-card">
          <h1>{t("Sign in")}</h1>
          <p>{t("Use your demo account to open your clinic workspace.")}</p>
          <LoginForm />
        </section>
        <p className="callout login-note">{t("This demo uses fictional patient records.")}</p>
      </main>
    </div>
  );
}
