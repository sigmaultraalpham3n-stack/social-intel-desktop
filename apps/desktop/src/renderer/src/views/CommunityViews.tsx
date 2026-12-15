import { useEffect, useState } from "react";
import { normalizeDiscordInvite, type CommunityLinks } from "@sid/validation";
import { Card } from "../components/ui";
import { Icon } from "../components/Icons";
import { clean } from "./ViewersCard";

/**
 * The Discord invite (migration 000070): a slim "Join our Discord" strip on the Overview, a note on Feedback > Problem,
 * and the owner's setup card in Settings. Everything stays hidden until the owner pastes an invite link, so the server
 * can be set up later without an app update.
 */

let cached: Promise<CommunityLinks | null> | null = null;
const listeners = new Set<(l: CommunityLinks | null) => void>();
function loadLinks(force = false) {
  if (!cached || force) cached = window.desktop.community.links().catch(() => null);
  return cached;
}
function publish(l: CommunityLinks | null) {
  cached = Promise.resolve(l);
  listeners.forEach((f) => f(l));
}

/** The current Discord invite, or null when there isn't one (or the backend hasn't been updated yet). */
export function useDiscordInvite(): string | null {
  const [links, setLinks] = useState<CommunityLinks | null>(null);
  useEffect(() => {
    let live = true;
    void loadLinks().then((l) => { if (live) setLinks(l); });
    listeners.add(setLinks);
    return () => { live = false; listeners.delete(setLinks); };
  }, []);
  return links?.discordInvite ?? null;
}

/** The Discord mark (Simple Icons, CC0), drawn in the current text colour. */
export function DiscordLogo({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M20.317 4.37a19.79 19.79 0 00-4.885-1.515.074.074 0 00-.079.037c-.211.375-.445.865-.608 1.25a18.27 18.27 0 00-5.487 0 12.64 12.64 0 00-.617-1.25.077.077 0 00-.079-.037A19.74 19.74 0 003.677 4.37a.07.07 0 00-.032.028C.533 9.046-.32 13.58.099 18.058a.082.082 0 00.031.056 19.9 19.9 0 005.993 3.03.078.078 0 00.084-.028c.462-.63.873-1.295 1.226-1.994a.076.076 0 00-.042-.106 13.1 13.1 0 01-1.872-.892.077.077 0 01-.008-.128c.126-.094.252-.192.372-.291a.074.074 0 01.078-.01c3.928 1.793 8.18 1.793 12.061 0a.074.074 0 01.079.009c.12.099.246.198.373.292a.077.077 0 01-.007.128 12.3 12.3 0 01-1.873.891.077.077 0 00-.041.107c.36.698.772 1.363 1.225 1.993a.076.076 0 00.084.029 19.84 19.84 0 006.002-3.03.077.077 0 00.032-.055c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 00-.031-.029zM8.02 15.331c-1.183 0-2.157-1.086-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.095 2.157 2.42 0 1.332-.956 2.418-2.157 2.418zm7.975 0c-1.183 0-2.157-1.086-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.095 2.157 2.42 0 1.332-.946 2.418-2.157 2.418z" />
    </svg>
  );
}

function JoinButton({ label = "Join Discord" }: { label?: string }) {
  return (
    <button className="btn discord-btn" onClick={() => void window.desktop.community.openDiscord()}>
      <DiscordLogo size={15} />{label}
    </button>
  );
}

const HIDE_KEY = "sid.discordStripHiddenAt";
const HIDE_DAYS = 30;

/** Overview: one slim, dismissible line. Hidden for 30 days after "Hide". */
export function DiscordStrip() {
  const invite = useDiscordInvite();
  const [hidden, setHidden] = useState(() => {
    const at = Number(localStorage.getItem(HIDE_KEY) ?? 0);
    return at > 0 && Date.now() - at < HIDE_DAYS * 86400000;
  });
  if (!invite || hidden) return null;
  return (
    <div className="discord-strip" role="complementary" aria-label="Join our Discord">
      <span className="discord-mark"><DiscordLogo size={18} /></span>
      <div className="discord-copy">
        <b>Join the Trendscope Discord</b>
        <span className="faint small">Trend talk, early news about updates, and quick help from the team.</span>
      </div>
      <JoinButton />
      <button className="discord-hide" aria-label="Hide for 30 days" title="Hide for 30 days"
        onClick={() => { localStorage.setItem(HIDE_KEY, String(Date.now())); setHidden(true); }}>
        <Icon name="close" size={14} />
      </button>
    </div>
  );
}

/** Feedback > Problem: points people to Discord for a quicker answer. */
export function DiscordProblemNote() {
  const invite = useDiscordInvite();
  if (!invite) return null;
  return (
    <div className="discord-note" role="note">
      <span className="discord-mark"><DiscordLogo size={16} /></span>
      <div className="discord-copy">
        <b>Need help fast?</b>
        <span className="small">You'll usually get a quicker answer in our Discord server. Post your problem in the help channel, or send it here as well.</span>
      </div>
      <JoinButton label="Open Discord" />
    </div>
  );
}

/** Settings, owner only: paste or clear the invite link. */
export function DiscordSetupCard() {
  const invite = useDiscordInvite();
  const [value, setValue] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const shown = value ?? invite ?? "";
  const save = () => {
    const link = normalizeDiscordInvite(shown);
    setMsg(null); setError(null);
    if (link === null) { setError("That isn't a Discord invite link. It should look like https://discord.gg/AbC123."); return; }
    setBusy(true);
    void window.desktop.admin.setDiscordInvite(link)
      .then((l) => { publish(l); setValue(l?.discordInvite ?? ""); setMsg(l?.discordInvite ? "Saved. Everyone now sees the Discord card." : "Saved. The Discord card and note are hidden."); })
      .catch((e: Error) => setError(clean(e))).finally(() => setBusy(false));
  };
  return (
    <Card span={7} i={5} title="Discord invite" icon="feedback"
      sub="Shows a small Join Discord card on everyone's Overview and a Discord note when someone reports a Problem."
      right={invite ? <span className="badge" style={{ color: "var(--good)" }}>Live</span> : <span className="badge">Not set: hidden</span>}>
      <div className="setting" style={{ borderBottom: 0, gap: 10 }}>
        <input style={{ flex: 1 }} value={shown} onChange={(e) => setValue(e.target.value)} placeholder="https://discord.gg/..." aria-label="Discord invite link"
          onKeyDown={(e) => { if (e.key === "Enter" && !busy) save(); }} />
        <button className="btn primary" disabled={busy} onClick={save}>Save</button>
      </div>
      <div className="faint tiny">Use an invite that never expires (Discord: Invite People, Edit invite link, Expire After: Never). Leave empty and save to hide it.</div>
      {error && <div className="small" style={{ color: "var(--warn)", marginTop: 6 }}>{error}</div>}
      {msg && <div className="small" style={{ color: "var(--good)", marginTop: 6 }}>{msg}</div>}
    </Card>
  );
}
