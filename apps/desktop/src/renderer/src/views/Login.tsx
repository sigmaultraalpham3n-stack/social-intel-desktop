import { useState } from "react";
import type { AuthStatus } from "@sid/validation";
import { DowntimeCover, usePause } from "../lib/downtime";
import { SocialRow } from "./CommunityViews";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const clean = (e: unknown) => (e instanceof Error ? e.message : String(e)).replace(/^Error invoking remote method '[^']+': (Error: )?/, "").replace(/^Request failed: [a-z:-]+/, "").trim();

/**
 * First screen. Sign in with the email and password you were given or chose; or ask for access ("Request access"),
 * which creates your login straight away but it only works once the owner approves it.
 */
export function Login({ status, onDone }: { status: AuthStatus; onDone(s: AuthStatus): void }) {
  const [mode, setMode] = useState<"sign-in" | "request" | "sent">("sign-in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [password2, setPassword2] = useState("");
  const [name, setName] = useState("");
  const [note, setNote] = useState("");
  const [show, setShow] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const requestPause = usePause("link.request-access");
  const socialsPause = usePause("login.socials");

  if (!status.configured) {
    return (
      <div className="login-wrap"><div className="login">
        <span className="brand-mark" /><h1>Trendscope</h1>
        <p>This copy of the app isn't connected to the Trendscope server.</p>
        <p className="muted">Download the app again from the official download page and install it over this one.</p>
      </div></div>
    );
  }

  const signIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      onDone(await window.desktop.auth.signIn(email.trim(), password));
    } catch {
      setError("Sign-in failed. Check the email and password. Passwords are case-sensitive.");
    } finally {
      setBusy(false);
      setPassword("");
    }
  };

  const request = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) { setError("Type your name so the owner knows who you are."); return; }
    if (!EMAIL.test(email.trim())) { setError("That email address doesn't look right."); return; }
    if (password.length < 10) { setError("Choose a password of at least 10 characters."); return; }
    if (password !== password2) { setError("The two passwords are different. Type the same password twice."); return; }
    setBusy(true);
    setError(null);
    try {
      await window.desktop.auth.requestAccess({ email: email.trim(), password, name: name.trim(), ...(note.trim() ? { note: note.trim() } : {}) });
      setMode("sent");
      setPassword(""); setPassword2("");
    } catch (err) {
      setError(clean(err) || "Couldn't send the request. Try again.");
    } finally {
      setBusy(false);
    }
  };

  if (mode === "sent") {
    return (
      <div className="login-wrap"><div className="login">
        <span className="brand-mark" /><h1>Request sent</h1>
        <p>Thanks, {name.trim() || "friend"}! The owner will see your request in the app.</p>
        <p className="muted small">Once you're approved, sign in here with <b>{email.trim()}</b> and the password you just chose. Until then, signing in shows "Waiting for approval".</p>
        <button className="btn primary" onClick={() => { setMode("sign-in"); setError(null); }}>Back to sign in</button>
      </div></div>
    );
  }

  if (mode === "request" && requestPause) {
    return (
      <div className="login-wrap"><div style={{ maxWidth: 480, display: "flex", flexDirection: "column", gap: 12 }}>
        <DowntimeCover pause={requestPause} label="Requesting access" />
        <button className="btn" onClick={() => { setMode("sign-in"); setError(null); }}>Back to sign in</button>
      </div></div>
    );
  }

  if (mode === "request") {
    return (
      <div className="login-wrap"><form className="login" onSubmit={request}>
        <span className="brand-mark" /><h1>Request access</h1>
        <p className="muted small">Choose the email and password you'll sign in with. The owner approves new people by hand, usually within a day.</p>
        <label>Your name<input value={name} maxLength={40} onChange={(e) => setName(e.target.value)} placeholder="So the owner knows who you are" required /></label>
        <label>Email<input type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required /></label>
        <label>Choose a password <span className="faint small">(10+ characters)</span>
          <input type={show ? "text" : "password"} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} minLength={10} maxLength={72} required />
        </label>
        <label>Type it again<input type={show ? "text" : "password"} autoComplete="new-password" value={password2} onChange={(e) => setPassword2(e.target.value)} maxLength={72} required /></label>
        <label className="login-check"><input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} /> Show password</label>
        <label>Note for the owner <span className="faint small">(optional)</span><input value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Discord name" /></label>
        {error && <p className="error">{error}</p>}
        <button className="btn primary" disabled={busy}>{busy ? "Sending…" : "Send request"}</button>
        <button type="button" className="link small" onClick={() => { setMode("sign-in"); setError(null); }}>I already have a login</button>
      </form></div>
    );
  }

  return (
    <div className="login-wrap"><div className="login-stack"><form className="login" onSubmit={signIn}>
      <span className="brand-mark" /><h1>Trendscope</h1>
      <p className="muted">Sign in with your Trendscope email and password.</p>
      <label>Email<input type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required /></label>
      <label>Password<input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required /></label>
      {error && <p className="error">{error}</p>}
      <button className="btn primary" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
      <p className="faint small" style={{ margin: "6px 0 0", textAlign: "center" }}>
        New here? <button type="button" className="link" onClick={() => { setMode("request"); setError(null); }}>Request access</button>
      </p>
      <p className="faint tiny" style={{ margin: 0, textAlign: "center" }}>Forgot your password? Ask the owner to set a new one for you.</p>
    </form>{!socialsPause && <SocialRow />}</div></div>
  );
}
