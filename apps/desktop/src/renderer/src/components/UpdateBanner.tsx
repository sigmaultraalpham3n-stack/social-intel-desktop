import { useEffect, useState } from "react";
import type { UpdateInfo } from "@sid/validation";
import { Icon } from "./Icons";

/** Shows "Version X is ready" when the download page has a newer version. Checks at start and hourly. */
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
        {info.early && <span className="badge beta-badge" title="You're getting this version before everyone else.">Early access</span>}
        <span className="faint small"> · you have {info.current}. Install now downloads it (about 120 MB), checks it, then the installer opens; your login and settings are kept.</span>
        {error && <div className="small" style={{ color: "var(--warn)" }}>{error}</div>}
      </div>
      <button className="btn" onClick={() => setDismissed(info.version)}>Later</button>
      <button className="btn primary" disabled={busy}
        onClick={() => { setBusy(true); setError(null); void window.desktop.update.install().then((r) => { if (!r.started) setError("No newer version was found. Try again later."); }).catch((e: Error) => setError(e.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, ""))).finally(() => setBusy(false)); }}>
        {busy ? "Downloading…" : "Install now"}
      </button>
    </div>
  );
}
