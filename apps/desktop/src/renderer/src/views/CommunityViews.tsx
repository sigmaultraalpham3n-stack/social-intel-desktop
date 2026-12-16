import { useEffect, useState, type ReactElement } from "react";
import type { CommunityLinks } from "@sid/validation";
import type { SocialPlatform } from "@sid/shared";
import { Icon } from "../components/Icons";

/**
 * The Discord invite (migration 000070): a slim "Join our Discord" strip on the Overview, a note on Feedback > Problem,
 * and the owner's setup card in Settings (DiscordSetupCard.tsx, kept apart so the first screen doesn't load the
 * validation library). Everything stays hidden until the owner pastes an invite link, so the server
 * can be set up later without an app update.
 */

let cached: Promise<CommunityLinks | null> | null = null;
const listeners = new Set<(l: CommunityLinks | null) => void>();
function loadLinks(force = false) {
  if (!cached || force) cached = window.desktop.community.links().catch(() => null);
  return cached;
}
export function publish(l: CommunityLinks | null) {
  cached = Promise.resolve(l);
  listeners.forEach((f) => f(l));
}

/** All community links (Discord, TikTok, YouTube, Instagram); null until loaded or before the backend update. */
export function useCommunityLinks(): CommunityLinks | null {
  const [links, setLinks] = useState<CommunityLinks | null>(null);
  useEffect(() => {
    let live = true;
    void loadLinks().then((l) => { if (live) setLinks(l); });
    listeners.add(setLinks);
    return () => { live = false; listeners.delete(setLinks); };
  }, []);
  return links;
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

/** TikTok mark (Simple Icons, CC0). */
export function TikTokLogo({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M12.525.02c1.31-.02 2.61-.01 3.91-.02.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03c-1.44-.05-2.89-.35-4.2-.97-.57-.26-1.1-.59-1.62-.93-.01 2.92.01 5.84-.02 8.75-.08 1.4-.54 2.79-1.35 3.94-1.31 1.92-3.58 3.17-5.91 3.21-1.43.08-2.86-.31-4.08-1.03-2.02-1.19-3.44-3.37-3.65-5.71-.02-.5-.03-1-.01-1.49.18-1.9 1.12-3.72 2.58-4.96 1.66-1.44 3.98-2.13 6.15-1.72.02 1.48-.04 2.96-.04 4.44-.99-.32-2.15-.23-3.02.37-.63.41-1.11 1.04-1.36 1.75-.21.51-.15 1.07-.14 1.61.24 1.64 1.82 3.02 3.5 2.87 1.12-.01 2.19-.66 2.77-1.61.19-.33.4-.67.41-1.06.1-1.79.06-3.57.07-5.36.01-4.03-.01-8.05.02-12.07z" />
    </svg>
  );
}

/** YouTube mark (Simple Icons, CC0). */
export function YouTubeLogo({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z" />
    </svg>
  );
}

/** A simple camera-outline Instagram glyph. */
export function InstagramLogo({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
      <rect x="2.5" y="2.5" width="19" height="19" rx="5.5" /><circle cx="12" cy="12" r="4.4" /><circle cx="17.6" cy="6.4" r="1.1" fill="currentColor" stroke="none" />
    </svg>
  );
}

const SOCIAL_ROW: { id: SocialPlatform; key: keyof CommunityLinks; label: string; Logo: (p: { size?: number }) => ReactElement }[] = [
  { id: "discord", key: "discordInvite", label: "Join our Discord", Logo: DiscordLogo },
  { id: "tiktok", key: "tiktok", label: "Trendscope on TikTok", Logo: TikTokLogo },
  { id: "youtube", key: "youtube", label: "Trendscope on YouTube", Logo: YouTubeLogo },
  { id: "instagram", key: "instagram", label: "Trendscope on Instagram", Logo: InstagramLogo },
];

/**
 * Sign-in screen: one quiet row of round brand buttons under the sign-in box. Only links the owner has set show;
 * with none set, nothing shows at all.
 */
export function SocialRow() {
  const links = useCommunityLinks();
  const shown = links ? SOCIAL_ROW.filter((s) => links[s.key]) : [];
  if (!shown.length) return null;
  return (
    <div className="social-row" aria-label="Trendscope community">
      <span className="social-row-label">Join the community</span>
      <span className="social-row-btns">
        {shown.map(({ id, label, Logo }) => (
          <button key={id} type="button" className={`social-btn social-${id}`} title={label} aria-label={label} onClick={() => void window.desktop.community.openSocial(id)}>
            <Logo size={17} />
          </button>
        ))}
      </span>
    </div>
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
