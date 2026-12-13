import { useEffect, useState } from "react";
import type { UpdateInfo } from "@sid/validation";
import { Icon } from "./Icons";

/** Shows "Version X is ready" when a newer installer has been built on this PC. Checks at start and hourly. */
export function UpdateBanner() {
  const [info, setInfo] = useState<UpdateInfo | null>(null);
  const [dismissed, setDismissed] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    const check = () => void window.desktop.update.check().then(setInfo).catch(() => undefined);
    check();
    const t = setInterval(check, 60 * 60 * 1000);
    return () => clearInterval(t);
  }, []);
  if (!info?.available || !info.version || dismissed === info.version) return null;
  return (
    <div className="card update-banner" role="status">
      <Icon name="refresh" size={16} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <b>Version {info.version} is ready</b>
        <span className="faint small"> · you have {info.current}. The app closes, the installer opens; click through it and your settings are kept.</span>
        {error && <div className="small" style={{ color: "var(--warn)" }}>{error}</div>}
      </div>
      <button className="btn" onClick={() => setDismissed(info.version)}>Later</button>
      <button className="btn primary" disabled={busy}
        onClick={() => { setBusy(true); setError(null); void window.desktop.update.install().then((r) => { if (!r.started) setError("The installer wasn't found any more."); }).catch((e: Error) => setError(e.message)).finally(() => setBusy(false)); }}>
        Install now
      </button>
    </div>
  );
}
