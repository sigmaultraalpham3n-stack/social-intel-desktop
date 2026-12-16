import { useEffect, useState } from "react";
import type { UpdateInfo } from "@sid/validation";
import { Icon } from "./Icons";
import { Avatar } from "./Avatar";
import { displayName, useProfile } from "../lib/profile";
import { useDowntime } from "../lib/downtime";
import { DiscordLogo, useDiscordInvite } from "../views/CommunityViews";
import { HomePinNudge, PinGuide } from "../views/ShortcutsCard";

/**
 * The home screen shown once each time the app opens after sign-in (2026-12-15): a greeting, whether a new version
 * is ready (with Install), a Join our Discord button (only once the owner has set an invite) and Start app.
 * The app behind it is already loading, so pressing Start is instant. Paused in Downtime as "home".
 * Until Trendscope is pinned it also offers "Pin to taskbar" / "Add to desktop" (2026-12-16, Downtime "home.pin").
 */
export function HomeScreen({ email, onStart }: { email: string | null; onStart(): void }) {
  const { profile } = useProfile();
  const invite = useDiscordInvite();
  const discordPaused = useDowntime().paused.has("overview.discord");
  const [update, setUpdate] = useState<UpdateInfo | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pinGuide, setPinGuide] = useState(false);
  useEffect(() => { void window.desktop.update.check().then(setUpdate).catch(() => setUpdate(null)); }, []);
  useEffect(() => {
    if (pinGuide) return; // the pin guide has its own Escape
    const onKey = (e: KeyboardEvent) => { if (e.key === "Enter" || e.key === "Escape") { e.preventDefault(); onStart(); } };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onStart, pinGuide]);
  const name = displayName(profile, email);
  const hour = new Date().getHours();
  const greet = hour < 5 ? "Up late" : hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  const hasUpdate = Boolean(update?.available && update.version);
  return (
    <div className="home-back" role="dialog" aria-modal="true" aria-label="Welcome">
      <div className="home-card">
        <span className="brand home-brand"><span className="brand-mark" />Trendscope</span>
        <Avatar src={profile?.avatar} name={name} size={84} plus={Boolean(profile?.isVip)} frame={profile?.frameId} />
        <h1 className="home-greet">{greet}, {name}</h1>
        <div className={`home-update${hasUpdate ? " ready" : ""}`} role="status">
          <Icon name="refresh" size={16} />
          {update === undefined ? <span className="faint small">Checking for updates…</span>
            : hasUpdate ? (
              <>
                <span style={{ flex: 1 }}><b>Version {update!.version} is ready</b><span className="faint small"> · you have {update!.current}</span></span>
                <button className="btn primary" disabled={busy}
                  onClick={() => { setBusy(true); setError(null); void window.desktop.update.install().then((r) => { if (!r.started) setError("No newer version was found. Try again later."); }).catch(() => setError("Couldn't download it. Try again from the banner later.")).finally(() => setBusy(false)); }}>
                  {busy ? "Downloading…" : "Install update"}
                </button>
              </>
            ) : <span className="small">{update ? `You're up to date (v${update.current}).` : "Couldn't check for updates right now."}</span>}
        </div>
        {error && <div className="small" style={{ color: "var(--warn)" }}>{error}</div>}
        <HomePinNudge onGuide={() => setPinGuide(true)} />
        {pinGuide && <PinGuide onClose={() => setPinGuide(false)} />}
        <div className="home-actions">
          {invite && !discordPaused && (
            <button className="btn discord-btn home-discord" onClick={() => void window.desktop.community.openDiscord()}>
              <DiscordLogo size={16} />Join our Discord
            </button>
          )}
          <button className="btn primary home-start" onClick={onStart} autoFocus>Start app<Icon name="chevronRight" size={16} /></button>
        </div>
      </div>
    </div>
  );
}
