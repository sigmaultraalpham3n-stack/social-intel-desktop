import type { AuthStatus } from "@sid/validation";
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
      <Card span={12} i={2} title="Coming later" icon="settings">
        <p className="muted small" style={{ margin: 0 }}>Budget caps, refresh schedule and notification rules will be editable here in a later step.</p>
      </Card>
    </div>
  );
}
