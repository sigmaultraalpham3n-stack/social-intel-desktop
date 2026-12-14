import { useEffect, useState } from "react";
import type { AuthStatus, BudgetCap, JobSchedule, LocalSettings, ScheduledJob, ViewerInfo } from "@sid/validation";
import { Switch } from "../components/ui";
import { Card } from "../components/ui";
import { Icon } from "../components/Icons";
import type { Theme } from "../lib/theme";
import { useIsOwner } from "../lib/role";
import { DigestCard, DisplayCard, UsageCard } from "./SettingsExtras";

export function SettingsView({ email, theme, onTheme, onSignedOut, version }: {
  email: string | null; theme: Theme; onTheme(t: Theme): void; onSignedOut(s: AuthStatus): void; version: string | null;
}) {
  const owner = useIsOwner();
  return (
    <div className="bento">
      <Card span={7} i={0} title="Appearance" icon="sun">
        <div className="setting">
          <div><div>Theme</div><div className="faint small">Dark is the default. Your choice is remembered on this PC.</div></div>
          <div className="seg" role="radiogroup" aria-label="Theme">
            <button className={theme === "dark" ? "on" : ""} onClick={() => onTheme("dark")} role="radio" aria-checked={theme === "dark"}><Icon name="moon" size={14} />Dark</button>
            <button className={theme === "light" ? "on" : ""} onClick={() => onTheme("light")} role="radio" aria-checked={theme === "light"}><Icon name="sun" size={14} />Light</button>
          </div>
        </div>
      </Card>
      <Card span={5} i={1} title="Account" icon="creators">
        <div className="setting">
          <div><div>Signed in as</div><div className="faint small">{email ?? "Not available"}{owner ? " · Owner" : " · View only"}</div></div>
          <button className="btn" onClick={() => void window.desktop.auth.signOut().then(onSignedOut)}><Icon name="logout" size={14} />Sign out</button>
        </div>
        <div className="setting"><div className="faint small">App version</div><div className="small">{version ? `v${version}` : "Not available"}</div></div>
      </Card>
      <DisplayCard />
      <DigestCard />
      <UsageCard />
      <BackgroundCard owner={owner} />
      {owner && <ScheduleCard />}
      {owner && <BudgetCard />}
      {owner && <SharingCard />}
      {!owner && (
        <Card span={5} i={3} title="Shared view" icon="eye" sub="This login can look at everything but change only its own things.">
          <p className="faint small" style={{ margin: 0 }}>You can change your appearance, background and pop-up settings, your saved items and your alert switches. Collection schedules, budgets, the pause switch and connected accounts are managed by the owner.</p>
        </Card>
      )}
    </div>
  );
}

function BackgroundCard({ owner }: { owner: boolean }) {
  const [local, setLocal] = useState<LocalSettings | null>(null);
  const [collecting, setCollecting] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    void window.desktop.settings.get().then(setLocal).catch(() => undefined);
    if (owner) void window.desktop.monitoring.get().then((m) => setCollecting(m.enabled)).catch(() => undefined);
    return window.desktop.on("settings-changed", () => { void window.desktop.settings.get().then(setLocal); });
  }, [owner]);
  const patch = (p: Partial<LocalSettings>) => void window.desktop.settings.set(p).then(setLocal);
  return (
    <Card span={7} i={2} title="Background" icon="layers" sub="How Social Intel keeps running when you're not looking at it.">
      <div className="setting">
        <div><div>Keep running in the tray when closed</div><div className="faint small">Closing the window hides it next to the clock so alerts keep arriving. Right-click the tray icon and choose Quit to exit.</div></div>
        <Switch label="Keep running in the tray" on={local?.closeToTray ?? true} disabled={!local} onChange={(v) => patch({ closeToTray: v })} />
      </div>
      <div className="setting" style={owner ? undefined : { borderBottom: 0 }}>
        <div><div>Start with Windows</div><div className="faint small">Opens quietly in the tray when you sign in to Windows (installed app only).</div></div>
        <Switch label="Start with Windows" on={local?.startWithWindows ?? false} disabled={!local} onChange={(v) => patch({ startWithWindows: v })} />
      </div>
      {owner && <div className="setting" style={{ borderBottom: 0 }}>
        <div>
          <div>Cloud data collection {collecting === false && <span className="badge" style={{ marginLeft: 6, color: "#f59e0b" }}>Paused</span>}</div>
          <div className="faint small">Pausing stops the scheduled YouTube and Twitch collections (and their API use) until you resume. Existing data stays.</div>
        </div>
        <Switch label="Cloud data collection" on={collecting ?? true} disabled={collecting === null || busy}
          onChange={(v) => { setBusy(true); void window.desktop.monitoring.set(v).then((m) => setCollecting(m.enabled)).finally(() => setBusy(false)); }} />
      </div>}
    </Card>
  );
}
const JOB_NAME: Record<ScheduledJob, string> = { "collect-youtube": "YouTube trending", "collect-twitch": "Twitch streams and clips", "collect-own": "Your own accounts" };
const JOB_NOTE: Record<ScheduledJob, string> = {
  "collect-youtube": "Free. Even hourly uses about 5% of the daily YouTube quota.",
  "collect-twitch": "Free. Clips are refreshed every 3 hours whatever you pick.",
  "collect-own": "Free. Public channel stats change slowly.",
};
const every = (m: number) => (m < 60 ? `Every ${m} min` : m === 60 ? "Every hour" : m === 1440 ? "Once a day" : `Every ${m / 60} hours`);

function ScheduleCard() {
  const [rows, setRows] = useState<JobSchedule[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<ScheduledJob | null>(null);
  useEffect(() => { void window.desktop.schedule.get().then(setRows).catch((e: Error) => setError(e.message)); }, []);
  const change = (job: ScheduledJob, m: number) => {
    setBusy(job); setError(null);
    void window.desktop.schedule.set(job, m).then(setRows).catch((e: Error) => setError(e.message)).finally(() => setBusy(null));
  };
  return (
    <Card span={7} i={3} title="Refresh schedule" icon="clock" sub="How often the cloud collects new data. Changes apply from the next run; your PC can be off.">
      {error && <div className="small" style={{ color: "var(--warn)", marginBottom: 8 }}>{error}</div>}
      {!rows && !error && <div className="faint small">Loading…</div>}
      {rows?.map((r, i) => (
        <div key={r.job} className="setting" style={i === rows.length - 1 ? { borderBottom: 0 } : undefined}>
          <div><div>{JOB_NAME[r.job]}</div><div className="faint small">{JOB_NOTE[r.job]}</div></div>
          <select aria-label={`${JOB_NAME[r.job]} schedule`} value={r.everyMinutes} disabled={busy !== null}
            onChange={(e) => change(r.job, Number(e.target.value))}>
            {r.options.map((m) => <option key={m} value={m}>{every(m)}</option>)}
          </select>
        </div>
      ))}
    </Card>
  );
}

const SCOPE_NAME: Record<string, string> = { total: "Total (all paid services)", x: "X / Twitter", anthropic: "AI Insights (Anthropic)", apify: "Apify (off)", scrapecreators: "ScrapeCreators (off)" };

function BudgetCard() {
  const [rows, setRows] = useState<BudgetCap[] | null>(null);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  useEffect(() => { void window.desktop.budget.get().then(setRows).catch((e: Error) => setError(e.message)); }, []);
  const save = (scope: string) => {
    const v = Number(draft[scope]);
    if (!Number.isFinite(v) || v < 0 || v > 20) { setError("Enter an amount from $0 to $20."); return; }
    setError(null);
    void window.desktop.budget.set(scope, v).then((r) => { setRows(r); setDraft((d) => { const n = { ...d }; delete n[scope]; return n; }); setSaved(scope); })
      .catch((e: Error) => setError(e.message.replace(/^budget: /, "")));
  };
  return (
    <Card span={5} i={4} title="Monthly budget caps" icon="wallet" sub="Paid services stop before they go over these. The total can never exceed $20.">
      {error && <div className="small" style={{ color: "var(--warn)", marginBottom: 8 }}>{error}</div>}
      {!rows && !error && <div className="faint small">Loading…</div>}
      {rows?.map((r, i) => {
        const value = draft[r.scope] ?? r.capUsd.toFixed(2);
        const dirty = draft[r.scope] !== undefined && Number(draft[r.scope]) !== r.capUsd;
        return (
          <div key={r.scope} className="setting" style={i === rows.length - 1 ? { borderBottom: 0 } : undefined}>
            <div><div>{SCOPE_NAME[r.scope] ?? r.scope}</div><div className="faint small">${r.spentUsd.toFixed(2)} spent this month{saved === r.scope && !dirty ? " · saved" : ""}</div></div>
            <span style={{ display: "flex", gap: 6, alignItems: "center" }}>
              <span className="faint">$</span>
              <input style={{ width: 72 }} inputMode="decimal" aria-label={`${SCOPE_NAME[r.scope] ?? r.scope} cap`} value={value}
                onChange={(e) => setDraft((d) => ({ ...d, [r.scope]: e.target.value }))} onKeyDown={(e) => e.key === "Enter" && dirty && save(r.scope)} />
              <button className="btn" disabled={!dirty} onClick={() => save(r.scope)}>Save</button>
            </span>
          </div>
        );
      })}
    </Card>
  );
}

/** Owner only: one read-only login to share the app with someone. */
function SharingCard() {
  const [viewer, setViewer] = useState<ViewerInfo | null | undefined>(undefined);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  useEffect(() => { void window.desktop.viewer.get().then(setViewer).catch((e: Error) => { setViewer(null); setError(clean(e)); }); }, []);
  const run = (p: Promise<ViewerInfo | null>) => {
    setBusy(true); setError(null);
    void p.then((v) => { setViewer(v); setPassword(""); setEmail(""); setConfirmRemove(false); })
      .catch((e: Error) => setError(clean(e))).finally(() => setBusy(false));
  };
  const valid = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim()) && password.length >= 10 && password.length <= 72;
  return (
    <Card span={7} i={5} title="Share with one person" icon="creators" sub="Give one person a view-only login. They see all trends and data, and can change only their own saved items, alerts and appearance.">
      {error && <div className="small" style={{ color: "var(--warn)", marginBottom: 8 }}>{error}</div>}
      {viewer === undefined && <div className="faint small">Loading…</div>}
      {viewer && (
        <div className="setting" style={{ borderBottom: 0 }}>
          <div><div>{viewer.email}</div><div className="faint small">View only · added {new Date(viewer.addedAt).toLocaleDateString()}</div></div>
          {confirmRemove
            ? <span style={{ display: "flex", gap: 6 }}><button className="btn" disabled={busy} onClick={() => run(window.desktop.viewer.remove())}>Yes, remove</button><button className="btn" disabled={busy} onClick={() => setConfirmRemove(false)}>Cancel</button></span>
            : <button className="btn" disabled={busy} onClick={() => setConfirmRemove(true)}>Remove access</button>}
        </div>
      )}
      {viewer === null && (
        <>
          <div className="setting">
            <div><div>Their email</div><div className="faint small">They sign in to the app with this.</div></div>
            <input style={{ width: 220 }} type="email" aria-label="Viewer email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="off" />
          </div>
          <div className="setting">
            <div><div>A password for them</div><div className="faint small">10 or more characters. Tell it to them in person or by text.</div></div>
            <input style={{ width: 220 }} type="password" aria-label="Viewer password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" />
          </div>
          <div className="setting" style={{ borderBottom: 0 }}>
            <div className="faint small">Only one person can have access at a time. You can remove it whenever you like.</div>
            <button className="btn primary" disabled={!valid || busy} onClick={() => run(window.desktop.viewer.create(email.trim(), password))}>{busy ? "Creating…" : "Create login"}</button>
          </div>
        </>
      )}
    </Card>
  );
}

/** Electron wraps IPC errors; show only the readable part. */
function clean(e: Error): string {
  const m = e.message.replace(/^Error invoking remote method '[^']+': /, "").replace(/^Error: /, "").replace(/^Request failed: [a-z:-]+/, "").trim();
  return m || "Something went wrong. Try again.";
}
