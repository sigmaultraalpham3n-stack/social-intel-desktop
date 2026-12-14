/**
 * Parses what a person types to track an account ("@name", a channel/profile URL, a channel id or a login)
 * into a lookup the collectors understand. Pure and shared by the desktop app (validation) and the backend.
 */
export const TRACKABLE_PLATFORMS = ["youtube", "twitch", "kick"] as const;
export type TrackablePlatform = (typeof TRACKABLE_PLATFORMS)[number];

export type AccountRef =
  | { platform: "youtube"; by: "handle"; value: string } // "@name"
  | { platform: "youtube"; by: "id"; value: string } // "UC…" channel id
  | { platform: "twitch"; by: "login"; value: string } // lower-case login
  | { platform: "kick"; by: "slug"; value: string }; // lower-case channel slug

const YT_HANDLE = /^@?([A-Za-z0-9._-]{3,100})$/;
const YT_CHANNEL_ID = /^UC[A-Za-z0-9_-]{22}$/;
const TWITCH_LOGIN = /^[A-Za-z0-9_]{3,25}$/;
const KICK_SLUG = /^[A-Za-z0-9_-]{3,25}$/;

function asUrl(input: string): URL | null {
  const withScheme = /^https?:\/\//i.test(input) ? input : /^(www\.|m\.)?(youtube\.com|twitch\.tv|kick\.com)\//i.test(input) ? `https://${input}` : null;
  if (!withScheme) return null;
  try {
    return new URL(withScheme);
  } catch {
    return null;
  }
}

/** Returns null when the input can't be an account on that platform. */
export function parseAccountInput(platform: TrackablePlatform, raw: string): AccountRef | null {
  const input = raw.trim();
  if (!input || input.length > 200) return null;
  const url = asUrl(input);

  if (platform === "youtube") {
    if (url) {
      if (!/(^|\.)youtube\.com$/i.test(url.hostname)) return null;
      const [first, second] = url.pathname.split("/").filter(Boolean);
      if (first?.startsWith("@")) return parseAccountInput("youtube", decodeURIComponent(first));
      if (first === "channel" && second && YT_CHANNEL_ID.test(second)) return { platform, by: "id", value: second };
      return null;
    }
    if (YT_CHANNEL_ID.test(input)) return { platform, by: "id", value: input };
    const m = YT_HANDLE.exec(input);
    return m ? { platform, by: "handle", value: `@${m[1]!}` } : null;
  }

  if (platform === "kick") {
    if (url) {
      if (!/(^|\.)kick\.com$/i.test(url.hostname)) return null;
      const [first] = url.pathname.split("/").filter(Boolean);
      return first && KICK_SLUG.test(first) ? { platform, by: "slug", value: first.toLowerCase() } : null;
    }
    const slug = input.replace(/^@/, "");
    return KICK_SLUG.test(slug) ? { platform, by: "slug", value: slug.toLowerCase() } : null;
  }

  if (url) {
    if (!/(^|\.)twitch\.tv$/i.test(url.hostname)) return null;
    const [first] = url.pathname.split("/").filter(Boolean);
    return first && TWITCH_LOGIN.test(first) ? { platform, by: "login", value: first.toLowerCase() } : null;
  }
  const login = input.replace(/^@/, "");
  return TWITCH_LOGIN.test(login) ? { platform, by: "login", value: login.toLowerCase() } : null;
}

/** Canonical text stored for a tracked account, so "@Foo" and "youtube.com/@foo" don't become two rows. */
export function accountKey(ref: AccountRef): string {
  return ref.platform === "youtube" && ref.by === "handle" ? ref.value.toLowerCase() : ref.value;
}
