import { useEffect, useState } from "react";
import type { AuthStatus, BudgetCap, JobSchedule, LocalSettings, ScheduledJob } from "@sid/validation";
import { Switch } from "../components/ui";
import { Card } from "../components/ui";
import { Icon } from "../components/Icons";
import type { Theme } from "../lib/theme";
import { ROLE_LABEL, useIsAdmin, useRole } from "../lib/role";
import { DigestCard, DisplayCard, UsageCard } from "./SettingsExtras";
import { ViewersCard } from "./ViewersCard";
import { LifetimeTeaser } from "./LifetimeView";
import { VipCard } from "./VipViews";
import { ResetCard } from "./ResetCard";
import { DiscordSetupCard } from "./DiscordSetupCard";
import { ThemePicker } from "./ThemePicker";
import { Paused } from "../lib/downtime";
import { HandleForm, PictureButton } from "./ProfileEditor";
import { ShortcutsCard } from "./ShortcutsCard";

export function SettingsView({ email, theme, onTheme, onSignedOut, version, go }: {
  email: string | null; theme: Theme; onTheme(t: Theme): void; onSignedOut(s: AuthStatus): void; version: string | null; go(id: string): void;
}) {
  const owner = useIsAdmin();
  const role = useRole();
  return (
    <div className="bento">
      <LifetimeTeaser go={go} />
      <Card span={12} i={0} title="Appearance" icon="sun">
        <Paused feature="profile.theme" compact><ThemePicker /></Paused>
        <div className="setting">
          <div><div>Quick switch</div><div className="faint small">Back to Trendscope Dark or Light. Your theme follows you to other PCs.</div></div>
          <div className="seg" role="radiogroup" aria-label="Dark or light">
            <button className={theme === "dark" ? "on" : ""} onClick={() => onTheme("dark")} role="radio" aria-checked={theme === "dark"}><Icon name="moon" size={14} />Dark</button>
            <button className={theme === "light" ? "on" : ""} onClick={() => onTheme("light")} role="radio" aria-checked={theme === "light"}><Icon name="sun" size={14} />Light</button>
          </div>
        </div>
      </Card>
      <Card span={5} i={1} title="Account" icon="creators">
        <div className="setting">
          <div><div>Signed in as</div><div className="faint small">{email ?? "Not available"}{` · ${ROLE_LABEL[role]}`}</div></div>
          <button className="btn" onClick={() => void window.desktop.auth.signOut().then(onSignedOut)}><Icon name="logout" size={14} />Sign out</button>
        </div>
        <HandleForm />
        <div className="setting">
          <div><div>Profile picture</div><div className="faint small">Pick a photo, then drag and zoom it into the circle.</div></div>
          <span className="profile-row"><PictureButton email={email} size={40} /><PictureButton email={email} label="Change photo" /></span>
        </div>
        <div className="setting"><div className="faint small">App version</div><div className="small">{version ? `v${version}` : "Not available"}</div></div>
      </Card>
      <Paused feature="vip.buy" compact span={5}><VipCard /></Paused>
      <Paused feature="settings.display" compact span={7}><DisplayCard /></Paused>
      <Paused feature="notifications.popups" compact span={5}><DigestCard /></Paused>
      <UsageCard />
      <Paused feature="settings.background" compact span={7}><BackgroundCard owner={owner} /></Paused>
      <Paused feature="shortcuts" compact span={5}><ShortcutsCard /></Paused>
      {owner && <ScheduleCard />}
      {owner && <BudgetCard />}
      {owner && <Paused feature="settings.reset" compact span={12}><ResetCard /></Paused>}
      {role === "owner" && <DiscordSetupCard />}
      {owner && <Paused feature="settings.people" compact span={12}><ViewersCard /></Paused>}
      {!owner && (
        <Card span={5} i={3} title="Your own space" icon="eye" sub="Everything you save, track or link is yours alone.">
          <p className="faint small" style={{ margin: 0 }}>Your saved items, tracked accounts, Performance accounts, alerts and settings belong to your login only: nobody else using the app can see them, and you start with a clean slate. The trend data (Trending, Emerging, Topics and so on) is shared by everyone. App-wide settings like collection schedules and budgets are managed by the owner.</p>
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
    <Card span={7} i={2} title="Background" icon="layers" sub="How Trendscope keeps running when you're not looking at it.">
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
const JOB_NAME: Record<ScheduledJob, string> = { "collect-youtube": "YouTube trending", "collect-youtube-feeds": "YouTube wide scan", "collect-twitch": "Twitch streams and clips", "collect-own": "Your own accounts" };
const JOB_NOTE: Record<ScheduledJob, string> = {
  "collect-youtube": "Free. Reads the US and Canada charts to the end. Hourly uses about 15% of the daily YouTube quota.",
  "collect-youtube-feeds": "Free. Checks thousands of North American channels for new uploads. Slows itself down near the quota or the storage limit.",
  "collect-twitch": "Free. The top 800 English streams; clips every 2 hours whatever you pick.",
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
