/**
 * Downtime: every page and every feature the owner and co-owners can pause while it's being fixed (2026-12-15).
 *
 * STANDING RULE: every new page, card, button flow or account-linking step added to the app MUST get an entry here
 * (and a <Paused feature="..."> wrapper where it appears, plus a CHANNEL_FEATURES line if it has an IPC action).
 * The database stores pauses by id with no fixed list, so adding an entry here needs no migration.
 *
 * Kept free of zod and heavy imports: the first screen reads it.
 */

export type DowntimeArea = "Whole app" | "Start" | "Discover" | "Analyze" | "Personal" | "Account linking" | "Profile" | "System" | "Admin";

export interface DowntimeFeature {
  /** Stored in the database. Lowercase letters, digits, dots and dashes; never rename one (old pauses would be lost). */
  id: string;
  label: string;
  area: DowntimeArea;
  /** What pausing it stops, shown in the Downtime menu. */
  what: string;
  /** The page it lives on; pausing that page pauses this too. */
  page?: string;
}

/** Pauses every page and feature for everyone except the owner and co-owners. */
export const DOWNTIME_ALL = "all";

export const DOWNTIME_FEATURES: DowntimeFeature[] = [
  { id: DOWNTIME_ALL, label: "Whole app", area: "Whole app", what: "Every page and feature at once (the Downtime menu itself stays open for you)" },

  // Pages (ids match the sidebar sections)
  { id: "home", label: "Home screen", area: "Start", what: "The welcome screen shown when the app opens (update notice, Join Discord, Start app)" },
  { id: "guide", label: "Guide", area: "Start", what: "The Guide page" },
  { id: "overview", label: "Overview", area: "Discover", what: "The whole Overview page" },
  { id: "trending-now", label: "Trending Now", area: "Discover", what: "The Trending Now page" },
  { id: "emerging", label: "Emerging Trends", area: "Discover", what: "The Emerging Trends page" },
  { id: "videos", label: "Trending Videos", area: "Discover", what: "The Trending Videos page" },
  { id: "topics", label: "Trending Topics", area: "Discover", what: "The Trending Topics page" },
  { id: "creators", label: "Rising Creators", area: "Discover", what: "The Rising Creators page" },
  { id: "highlights", label: "Highlights", area: "Discover", what: "The Highlights page" },
  { id: "genres", label: "Genre Explorer", area: "Analyze", what: "The Genre Explorer page" },
  { id: "platforms", label: "Platform Analytics", area: "Analyze", what: "The Platform Analytics page" },
  { id: "recap", label: "Weekly Recap", area: "Analyze", what: "The Weekly Recap page" },
  { id: "ai", label: "AI Insights", area: "Analyze", what: "The AI Insights page" },
  { id: "tracked", label: "Tracked Accounts", area: "Personal", what: "The whole Tracked Accounts page" },
  { id: "performance", label: "Performance", area: "Personal", what: "The whole Performance page, including every account link on it" },
  { id: "search", label: "Search and Discovery", area: "Personal", what: "The Search page (and Ctrl+K)" },
  { id: "saved", label: "Saved", area: "Personal", what: "The Saved page" },
  { id: "notifications", label: "Notifications", area: "System", what: "The Notifications page" },
  { id: "feedback", label: "Feedback", area: "System", what: "The whole Feedback page" },
  { id: "settings", label: "Settings", area: "System", what: "The whole Settings page" },
  { id: "lifetime", label: "Lifetime", area: "System", what: "The whole Lifetime page" },

  // Parts of pages
  { id: "overview.messages", label: "Messages on the Overview", area: "Discover", page: "overview", what: "Messages from the owner and co-owners at the top of the Overview" },
  { id: "overview.discord", label: "Join Discord card", area: "Discover", page: "overview", what: "The Join our Discord card and the Discord note on Feedback" },
  { id: "login.socials", label: "Sign-in screen social links", area: "Discover", what: "The Discord, TikTok, YouTube and Instagram buttons under the sign-in box" },
  { id: "export", label: "Export to CSV", area: "Discover", what: "The Export buttons on every list" },
  { id: "saved.star", label: "Saving items (stars)", area: "Personal", what: "Starring or un-starring items, topics and creators" },
  { id: "tracked.refresh", label: "Re-check tracked accounts", area: "Personal", page: "tracked", what: "Refresh and remove buttons on tracked accounts" },
  { id: "performance.videos", label: "Per-video analytics", area: "Personal", page: "performance", what: "The expanded stats under each of your videos on Performance" },
  { id: "feedback.send", label: "Sending feedback", area: "System", page: "feedback", what: "The Send feedback form" },
  { id: "notifications.popups", label: "Windows pop-ups", area: "System", what: "Pop-up notifications and the daily digest settings" },
  { id: "settings.display", label: "Display, sound and speed", area: "System", page: "settings", what: "The Display, sound and speed card in Settings" },
  { id: "settings.background", label: "Background settings", area: "System", page: "settings", what: "The Background card in Settings" },
  { id: "settings.reset", label: "Reset Discover", area: "System", page: "settings", what: "The owner's reset button in Settings" },
  { id: "shortcuts", label: "Desktop and taskbar", area: "System", page: "settings", what: "The Desktop and taskbar card in Settings: Add to desktop and the pin-to-taskbar guide" },
  { id: "home.pin", label: "Pin to taskbar (home screen)", area: "Start", page: "home", what: "The Pin Trendscope to your taskbar button on the home screen" },
  { id: "vip.buy", label: "Buying VIP", area: "System", page: "settings", what: "The VIP card: Buy VIP and Manage subscription" },

  // Account linking (every flow that connects an outside account)
  { id: "link.youtube-channel", label: "Link a YouTube channel", area: "Account linking", page: "performance", what: "Linking or unlinking your YouTube channel by handle on Performance" },
  { id: "link.youtube-analytics", label: "YouTube Analytics (Google sign-in)", area: "Account linking", page: "performance", what: "Connect / Reconnect YouTube Analytics, which opens Google's sign-in" },
  { id: "link.tiktok", label: "Link TikTok", area: "Account linking", what: "The TikTok sign-in on Performance and Lifetime" },
  { id: "link.refresh", label: "Re-check and remove linked accounts", area: "Account linking", page: "performance", what: "Refresh and Disconnect for your linked accounts" },
  { id: "link.tracked-add", label: "Add a tracked account", area: "Account linking", page: "tracked", what: "Adding a YouTube, Twitch or Kick channel to Tracked Accounts" },
  { id: "link.request-access", label: "Request access (sign-in screen)", area: "Account linking", what: "New people asking for a login from the sign-in screen" },

  // Profile
  { id: "profile.username", label: "Changing usernames", area: "Profile", page: "lifetime", what: "Picking or changing a username" },
  { id: "profile.handle", label: "Changing @ handles", area: "Profile", page: "settings", what: "Changing your @ in Settings" },
  { id: "profile.tags", label: "Profile tags", area: "Profile", page: "lifetime", what: "Picking which earned tags show next to your name" },
  { id: "profile.photo-banner", label: "VIP photo banners", area: "Profile", page: "lifetime", what: "Uploading or wearing a photo as your banner (VIP)" },
  { id: "profile.frame", label: "Profile picture frames", area: "Profile", page: "lifetime", what: "Picking an animated picture frame (earned frames still arrive)" },
  { id: "profile.border", label: "Banner borders", area: "Profile", page: "lifetime", what: "Picking an animated border (weekly border drops still arrive)" },
  { id: "profile.picture", label: "Profile pictures", area: "Profile", page: "lifetime", what: "Uploading or removing a profile picture" },
  { id: "profile.banner", label: "Banners", area: "Profile", page: "lifetime", what: "Picking a banner (earned reward banners still arrive)" },
  { id: "profile.theme", label: "Themes", area: "Profile", what: "Picking and unlocking themes" },
  { id: "lifetime.inventory", label: "Inventory", area: "Profile", page: "lifetime", what: "The Inventory card on Lifetime" },

  // Admin pages (the owner and co-owners can always open these anyway)
  { id: "records", label: "Records", area: "Admin", what: "The Records page" },
  { id: "admin.inventory", label: "Giving and taking items", area: "Admin", what: "Owners and co-owners giving or taking banners, borders, tags and themes (one person or many)" },
  { id: "admin.handle", label: "Changing someone's @", area: "Admin", what: "Owners and co-owners changing a person's @ handle in Records or People" },
  { id: "updates", label: "Updates", area: "Admin", what: "The Updates page" },
  { id: "settings.people", label: "People and access requests", area: "Admin", page: "settings", what: "The People card in Settings" },
];

export const DOWNTIME_BY_ID: ReadonlyMap<string, DowntimeFeature> = new Map(DOWNTIME_FEATURES.map((f) => [f.id, f]));
export const DOWNTIME_ID_RE = /^[a-z][a-z0-9.-]{0,59}$/;

/** One paused feature, as the database returns it. */
export interface DowntimePause { feature: string; note: string | null; since: string; by: string | null }

/**
 * The pause that covers `feature`, if any: the whole app, the feature itself, or the page it sits on.
 * Returns the most specific one so its note is the one shown.
 */
export function pauseFor(paused: ReadonlyMap<string, DowntimePause>, feature: string): DowntimePause | null {
  const own = paused.get(feature);
  if (own) return own;
  const page = DOWNTIME_BY_ID.get(feature)?.page;
  if (page && paused.has(page)) return paused.get(page)!;
  return paused.get(DOWNTIME_ALL) ?? null;
}

/**
 * IPC actions that are refused while their feature is paused (the main process checks before doing anything), so a
 * paused feature can't be used even from a page that was already open. Channels not listed are never blocked.
 */
export const CHANNEL_FEATURES: Record<string, string> = {
  "own:link-youtube": "link.youtube-channel",
  "own:connect-youtube": "link.youtube-analytics",
  "own:connect-tiktok": "link.tiktok",
  "own:refresh": "link.refresh",
  "own:disconnect": "link.refresh",
  "tracked:add": "link.tracked-add",
  "tracked:refresh": "tracked.refresh",
  "tracked:remove": "tracked.refresh",
  "access:request": "link.request-access",
  "feedback:send": "feedback.send",
  "saved:set": "saved.star",
  "vip:checkout": "vip.buy",
  "shortcuts:add-desktop": "shortcuts",
  "vip:manage": "vip.buy",
  "discover:reset": "settings.reset",
  "community:open-discord": "overview.discord",
  "community:open-social": "login.socials",
  "admin:set-handle": "admin.handle",
  "admin:give-item": "admin.inventory",
  "admin:take-item": "admin.inventory",
  "admin:bulk-give": "admin.inventory",
};

/** profile:act actions go to their own features. */
export const PROFILE_ACTION_FEATURES: Record<string, string> = {
  username: "profile.username",
  handle: "profile.handle",
  tags: "profile.tags",
  border: "profile.border",
  frame: "profile.frame",
  "custom-banner": "profile.photo-banner",
  avatar: "profile.picture",
  banner: "profile.banner",
  theme: "profile.theme",
  "unlock-theme": "profile.theme",
};

export function featureLabel(id: string): string {
  return DOWNTIME_BY_ID.get(id)?.label ?? id;
}
