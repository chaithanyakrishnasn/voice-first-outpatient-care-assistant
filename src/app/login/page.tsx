import { redirect } from "next/navigation";
import { currentActor } from "../../lib/session";
import LoginForm from "./login-form";

export default async function LoginPage() {
  const actor = await currentActor();
  if (actor) redirect(`/${actor.role}`);

  return (
    <main className="login">
      <div className="brand"><span className="brand-mark" aria-hidden="true">W</span>WisprBot</div>
      <section className="card login-card">
        <h1>Sign in</h1>
        <p>Use your demo account to open your clinic workspace.</p>
        <LoginForm />
      </section>
      <p className="hint">This demo uses fictional patient records.</p>
    </main>
  );
}
