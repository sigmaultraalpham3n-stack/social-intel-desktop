import { useState } from "react";
import type { AuthStatus } from "@sid/validation";

export function Login({ status, onDone }: { status: AuthStatus; onDone(s: AuthStatus): void }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!status.configured) {
    return (
      <div className="login-wrap"><div className="login">
        <span className="brand-mark" /><h1>Social Intel</h1>
        <p>This copy of the app isn't connected to your Supabase project yet.</p>
        <p className="muted">Run <code>node scripts/setup-desktop-env.mjs</code> in the project folder, then rebuild the app.</p>
      </div></div>
    );
  }
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      onDone(await window.desktop.auth.signIn(email.trim(), password));
    } catch {
      setError("Sign-in failed. Check the email and password.");
    } finally {
      setBusy(false);
      setPassword("");
    }
  };
  return (
    <div className="login-wrap"><form className="login" onSubmit={submit}>
      <span className="brand-mark" /><h1>Social Intel</h1>
      <p className="muted">Sign in with the app login you created in Supabase.</p>
      <label>Email<input type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required /></label>
      <label>Password<input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required /></label>
      {error && <p className="error">{error}</p>}
      <button className="btn primary" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
    </form></div>
  );
}
