import { useEffect, useState } from "react";
import type { AuthStatus, LocalSettings } from "@sid/validation";
import { Switch } from "./PersonalViews";
import { Card } from "../components/ui";
import { Icon } from "../components/Icons";
import type { Theme } from "../lib/theme";

export function SettingsView({ email, theme, onTheme, onSignedOut, version }: {
  email: string | null; theme: Theme; onTheme(t: Theme): void; onSignedOut(s: AuthStatus): void; version: string | null;
}) {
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
          <div><div>Signed in as</div><div className="faint small">{email ?? "Not available"}</div></div>
          <button className="btn" onClick={() => void window.desktop.auth.signOut().then(onSignedOut)}><Icon name="logout" size={14} />Sign out</button>
        </div>
        <div className="setting"><div className="faint small">App version</div><div className="small">{version ? `v${version}` : "Not available"}</div></div>
      </Card>
      <BackgroundCard />
      <Card span={5} i={3} title="Coming later" icon="settings">
        <p className="muted small" style={{ margin: 0 }}>Budget caps and the refresh schedule will be editable here in a later step. Alert rules are on the Notifications page.</p>
      </Card>
    </div>
  );
}

function BackgroundCard() {
  const [local, setLocal] = useState<LocalSettings | null>(null);
  const [collecting, setCollecting] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    void window.desktop.settings.get().then(setLocal).catch(() => undefined);
    void window.desktop.monitoring.get().then((m) => setCollecting(m.enabled)).catch(() => undefined);
    return window.desktop.on("settings-changed", () => { void window.desktop.settings.get().then(setLocal); });
  }, []);
  const patch = (p: Partial<LocalSettings>) => void window.desktop.settings.set(p).then(setLocal);
  return (
    <Card span={7} i={2} title="Background" icon="layers" sub="How Social Intel keeps running when you're not looking at it.">
      <div className="setting">
        <div><div>Keep running in the tray when closed</div><div className="faint small">Closing the window hides it next to the clock so alerts keep arriving. Right-click the tray icon and choose Quit to exit.</div></div>
        <Switch label="Keep running in the tray" on={local?.closeToTray ?? true} disabled={!local} onChange={(v) => patch({ closeToTray: v })} />
      </div>
      <div className="setting">
        <div><div>Start with Windows</div><div className="faint small">Opens quietly in the tray when you sign in to Windows (installed app only).</div></div>
        <Switch label="Start with Windows" on={local?.startWithWindows ?? false} disabled={!local} onChange={(v) => patch({ startWithWindows: v })} />
      </div>
      <div className="setting" style={{ borderBottom: 0 }}>
        <div>
          <div>Cloud data collection {collecting === false && <span className="badge" style={{ marginLeft: 6, color: "#f59e0b" }}>Paused</span>}</div>
          <div className="faint small">Pausing stops the scheduled YouTube and Twitch collections (and their API use) until you resume. Existing data stays.</div>
        </div>
        <Switch label="Cloud data collection" on={collecting ?? true} disabled={collecting === null || busy}
          onChange={(v) => { setBusy(true); void window.desktop.monitoring.set(v).then((m) => setCollecting(m.enabled)).finally(() => setBusy(false)); }} />
      </div>
    </Card>
  );
}