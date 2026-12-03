import { useState, type FormEvent } from "react";
import { EMAIL_RE, ErrorSummary, Field, Icon, type FormErrors } from "../ui";
import { ApiError, api } from "../api/client";
import type { Me } from "../api/types";
import { Columns, Mark } from "../components/art";

const DEMO = { email: "demo@flowpilot.demo", password: "flowpilot-demo-2026" };

export function SignIn({ onSignedIn, offline }: { onSignedIn: (me: Me) => void; offline?: boolean }) {
  const [mode, setMode] = useState<"signin" | "register">("signin");
  const [f, setF] = useState({ name: "", workspace: "", email: "", password: "" });
  const [errors, setErrors] = useState<FormErrors>({});
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f, v: string) => setF((p) => ({ ...p, [k]: v }));

  const send = async (path: string, body: object) => {
    setBusy(true);
    try {
      onSignedIn(await api<Me>("POST", path, body));
    } catch (err) {
      setErrors({ form: (err as ApiError).message });
    } finally {
      setBusy(false);
    }
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const found: FormErrors = {};
    if (mode === "register" && !f.name.trim()) found.name = "Add your name.";
    if (!EMAIL_RE.test(f.email.trim())) found.email = "Enter a valid email address.";
    if (mode === "register" && f.password.length < 10) found.password = "Use at least 10 characters.";
    if (mode === "signin" && !f.password) found.password = "Enter your password.";
    setErrors(found);
    if (Object.keys(found).length) return;
    if (mode === "signin") send("/auth/login", { email: f.email.trim(), password: f.password });
    else send("/auth/register", { name: f.name.trim(), workspace: f.workspace.trim(), email: f.email.trim(), password: f.password });
  };

  return (
    <main className="auth" id="main-content">
      <section className="auth__intro">
        <span className="auth__brand">
          <Mark className="brand__mark" />
          FlowPilot
        </span>
        <h1 className="display">
          Work that <em>runs itself.</em>
        </h1>
        <p className="lead">Type tasks the way you'd say them, let rules do the busywork, and turn tracked time into an invoice in two clicks.</p>
        <div className="auth__example" aria-label="Example quick add">
          <code>Call Kamal fri 3pm #client ~30m @ravindu</code>
          <span>
            <Icon name="arrow" size={16} /> due Friday 15:00 · #client · 30 min · Ravindu
          </span>
        </div>
        <Columns className="auth__art" />
      </section>
      <section className="auth__card" aria-labelledby="auth-h">
        <p className="eyebrow">{mode === "signin" ? "Welcome back" : "Set up your workspace"}</p>
        <h2 id="auth-h" className="h2">
          {mode === "signin" ? "Sign in" : "Create your account"}
        </h2>
        {offline && (
          <p className="callout">
            <Icon name="info" size={18} /> The FlowPilot server isn't running. Start it with <code>docker compose up</code>, then reload.
          </p>
        )}
        <form className="form" onSubmit={submit} noValidate>
          {errors.form ? (
            <div className="callout callout--error" role="alert">
              <Icon name="info" size={18} />
              <p>{errors.form}</p>
            </div>
          ) : (
            <ErrorSummary errors={errors} />
          )}
          {mode === "register" && (
            <div className="form__row">
              <Field label="Your name" error={errors.name}>
                {(p) => <input {...p} className="input" value={f.name} onChange={(e) => set("name", e.target.value)} autoComplete="name" />}
              </Field>
              <Field label="Studio or team name" optional>
                {(p) => <input {...p} className="input" value={f.workspace} onChange={(e) => set("workspace", e.target.value)} />}
              </Field>
            </div>
          )}
          <Field label="Email" error={errors.email}>
            {(p) => <input {...p} type="email" className="input" value={f.email} onChange={(e) => set("email", e.target.value)} autoComplete="email" />}
          </Field>
          <Field label="Password" error={errors.password}>
            {(p) => <input {...p} type="password" className="input" value={f.password} onChange={(e) => set("password", e.target.value)} autoComplete={mode === "signin" ? "current-password" : "new-password"} />}
          </Field>
          <button type="submit" className="btn btn--primary auth__submit" disabled={busy || offline}>
            {busy ? <span className="spinner" aria-hidden="true" /> : <Icon name="arrow" size={18} />}
            {mode === "signin" ? "Sign in" : "Create workspace"}
          </button>
        </form>
        <button type="button" className="btn btn--text auth__switch" onClick={() => setMode(mode === "signin" ? "register" : "signin")}>
          {mode === "signin" ? "New here? Create a workspace" : "Already have an account? Sign in"}
        </button>
        <hr className="rule" />
        <button type="button" className="btn btn--quiet auth__demo" disabled={busy || offline} onClick={() => send("/auth/login", DEMO)}>
          <Icon name="bolt" size={18} /> Open the demo studio
        </button>
      </section>
    </main>
  );
}
