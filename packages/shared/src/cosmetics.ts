/**
 * Cosmetics catalog: profile banners and colour themes. The database seeds the same ids into public.cosmetics
 * (migration 20261215000040); a test keeps the two in step. Everything here is generated in code: no image files.
 *
 * Sources:
 * - drop: the 50 generated banners. Every 5 days each person gets 5 random ones (never the 5 from the drop before).
 * - reward: special banners unlocked by an achievement (claimed by the app once the achievement is done).
 * - special: special banners the server hands out from the account itself (owner, co-owner, beta tester, VIP).
 * - free: always available (the two default themes).
 * - unlock: themes. Free accounts pick 10 to unlock for good; VIP has all of them.
 */
export type CosmeticKind = "banner" | "theme" | "tag" | "border" | "frame";
export type CosmeticSource = "drop" | "reward" | "special" | "free" | "unlock";
export type Rarity = "common" | "rare" | "epic" | "legendary" | "special";

export type BannerPattern = "waves" | "grid" | "rays" | "orbs" | "peaks" | "crown" | "flask" | "star";
export interface BannerDef {
  id: string;
  name: string;
  rarity: Rarity;
  source: "drop" | "reward" | "special";
  pattern: BannerPattern;
  /** Two bright colours and a dark base. */
  colors: [string, string, string];
  /** For reward banners: the achievement that unlocks it. For special ones: what grants it. */
  unlock?: string;
  /** One line shown in the picker. */
  note?: string;
}

const PALETTES: [string, [string, string, string]][] = [
  ["Aurora", ["#7c5cff", "#22d3ee", "#0b1020"]],
  ["Sunset", ["#ff7a59", "#ff3d81", "#2a0f2f"]],
  ["Ocean", ["#0ea5e9", "#14b8a6", "#04192b"]],
  ["Ember", ["#f97316", "#ef4444", "#1c0a05"]],
  ["Mint", ["#34d399", "#a7f3d0", "#052e22"]],
  ["Candy", ["#f472b6", "#c084fc", "#2a0b2b"]],
  ["Midnight", ["#6366f1", "#38bdf8", "#020617"]],
  ["Gold", ["#fbbf24", "#f59e0b", "#1f1300"]],
  ["Glacier", ["#e0f2fe", "#93c5fd", "#0c1a2e"]],
  ["Volcano", ["#dc2626", "#fb923c", "#120404"]],
];
const PATTERNS: [BannerPattern, string][] = [["waves", "Waves"], ["grid", "Grid"], ["rays", "Rays"], ["orbs", "Orbs"], ["peaks", "Peaks"]];
/** Rarity by position in each group of 10: 5 common, 3 rare, 1 epic, 1 legendary. */
const RARITY_CYCLE: Rarity[] = ["common", "common", "rare", "common", "common", "rare", "common", "epic", "rare", "legendary"];

/** The 50 generated banners: 10 palettes x 5 patterns, ids banner.01 … banner.50. */
export const DROP_BANNERS: BannerDef[] = PATTERNS.flatMap(([pattern, pName], pi) =>
  PALETTES.map(([cName, colors], ci) => {
    const n = pi * PALETTES.length + ci + 1;
    return { id: `banner.${String(n).padStart(2, "0")}`, name: `${cName} ${pName}`, rarity: RARITY_CYCLE[(ci + pi * 3) % 10]!, source: "drop" as const, pattern, colors };
  }));

/** Special banners. Reward ones name the achievement id (apps/desktop lib/lifetime.ts) that unlocks them. */
export const SPECIAL_BANNERS: BannerDef[] = [
  { id: "banner.owner", name: "Founder", rarity: "special", source: "special", pattern: "crown", colors: ["#fbbf24", "#f472b6", "#12060a"], unlock: "owner", note: "The owner of Trendscope." },
  { id: "banner.coowner", name: "Co-owner", rarity: "special", source: "special", pattern: "crown", colors: ["#a78bfa", "#22d3ee", "#0a0718"], unlock: "co_owner", note: "Helps run Trendscope." },
  { id: "banner.beta", name: "Beta Tester", rarity: "special", source: "special", pattern: "flask", colors: ["#34d399", "#22d3ee", "#031614"], unlock: "beta", note: "Tested Trendscope before everyone else." },
  { id: "banner.vip", name: "VIP", rarity: "special", source: "special", pattern: "star", colors: ["#fde047", "#f59e0b", "#140c00"], unlock: "vip", note: "Trendscope VIP." },
  { id: "banner.lv10", name: "Oracle", rarity: "epic", source: "reward", pattern: "rays", colors: ["#8b7bff", "#f0abfc", "#0d0820"], unlock: "level10", note: "Reach level 10." },
  { id: "banner.lv20", name: "Legend", rarity: "legendary", source: "reward", pattern: "crown", colors: ["#f97316", "#fde047", "#140800"], unlock: "level20", note: "Reach level 20." },
  { id: "banner.lv50", name: "Trendscope Elite", rarity: "legendary", source: "reward", pattern: "star", colors: ["#22d3ee", "#e879f9", "#030712"], unlock: "level50", note: "Reach level 50." },
  { id: "banner.streak30", name: "Unstoppable", rarity: "epic", source: "reward", pattern: "peaks", colors: ["#ef4444", "#fbbf24", "#160303"], unlock: "streak30", note: "Keep a 30-day streak." },
  { id: "banner.days100", name: "Century", rarity: "epic", source: "reward", pattern: "orbs", colors: ["#38bdf8", "#a78bfa", "#06091a"], unlock: "days100", note: "Use the app on 100 days." },
  { id: "banner.lifer", name: "Lifer", rarity: "legendary", source: "reward", pattern: "waves", colors: ["#f472b6", "#fb923c", "#1a0510"], unlock: "fivehundred", note: "150 hours in the app." },
  { id: "banner.curator", name: "Curator", rarity: "rare", source: "reward", pattern: "grid", colors: ["#34d399", "#fbbf24", "#071a10"], unlock: "curator", note: "Save 100 things." },
  { id: "banner.voice", name: "Insider", rarity: "rare", source: "reward", pattern: "rays", colors: ["#60a5fa", "#34d399", "#04121f"], unlock: "voice5", note: "Send 5 pieces of feedback." },
  // Follower milestones on your own linked channels (2026-12-15). Achievement ids in apps/desktop lib/lifetime.ts.
  { id: "banner.yt-first", name: "First Subscriber", rarity: "common", source: "reward", pattern: "rays", colors: ["#ef4444", "#fca5a5", "#1a0505"], unlock: "yt1", note: "Get your first YouTube subscriber." },
  { id: "banner.yt-100", name: "Triple Digits", rarity: "rare", source: "reward", pattern: "peaks", colors: ["#f87171", "#fbbf24", "#140606"], unlock: "yt100", note: "Reach 100 YouTube subscribers." },
  { id: "banner.yt-1k", name: "One Thousand", rarity: "epic", source: "reward", pattern: "orbs", colors: ["#e5e7eb", "#ef4444", "#0b0b0f"], unlock: "yt1k", note: "Reach 1,000 YouTube subscribers." },
  { id: "banner.yt-100k", name: "Hundred K", rarity: "legendary", source: "reward", pattern: "crown", colors: ["#fde047", "#ef4444", "#120a00"], unlock: "yt100k", note: "Reach 100,000 YouTube subscribers." },
  { id: "banner.tt-ten", name: "Ten Fans", rarity: "common", source: "reward", pattern: "waves", colors: ["#25f4ee", "#fe2c55", "#05060a"], unlock: "tt10", note: "Reach 10 TikTok followers." },
  { id: "banner.tt-100", name: "Hundred Fans", rarity: "rare", source: "reward", pattern: "grid", colors: ["#fe2c55", "#25f4ee", "#0a0408"], unlock: "tt100", note: "Reach 100 TikTok followers." },
  { id: "banner.tt-10k", name: "Fan Favorite", rarity: "epic", source: "reward", pattern: "star", colors: ["#25f4ee", "#f0abfc", "#03080a"], unlock: "tt10k", note: "Reach 10,000 TikTok followers." },
  { id: "banner.tt-100k", name: "Icon", rarity: "legendary", source: "reward", pattern: "crown", colors: ["#fe2c55", "#fde047", "#0f0306"], unlock: "tt100k", note: "Reach 100,000 TikTok followers." },
  { id: "banner.complete", name: "Completionist", rarity: "legendary", source: "reward", pattern: "star", colors: ["#ffffff", "#8b7bff", "#08060f"], unlock: "all", note: "Unlock every other achievement." },
];
export const BANNERS: BannerDef[] = [...DROP_BANNERS, ...SPECIAL_BANNERS];
export const BANNER_BY_ID = new Map(BANNERS.map((b) => [b.id, b]));

export interface ThemeDef {
  id: string;
  name: string;
  /** Light themes also switch built-in light tweaks (shadows, chart grid). */
  mode: "dark" | "light";
  bg: string;
  surface: string;
  text: string;
  sub: string;
  accent: string;
  accent2: string;
  source: "free" | "unlock";
}
const T = (slug: string, name: string, mode: "dark" | "light", bg: string, surface: string, text: string, sub: string, accent: string, accent2: string, source: "free" | "unlock" = "unlock"): ThemeDef =>
  ({ id: `theme.${slug}`, name, mode, bg, surface, text, sub, accent, accent2, source });

/** 34 colour themes. The first two are free for everyone; free accounts pick 10 more, VIP gets all. */
export const THEMES: ThemeDef[] = [
  T("dark", "Trendscope Dark", "dark", "#07080a", "#0e0f12", "#eceef2", "#a4a9b4", "#8b7bff", "#22d3ee", "free"),
  T("light", "Trendscope Light", "light", "#f4f5f8", "#ffffff", "#14161b", "#555b67", "#6d5cf5", "#0891b2", "free"),
  T("carbonite", "Carbonite", "dark", "#1c1c1e", "#262628", "#e8e8e8", "#9a9a9a", "#f66e0d", "#ffb347"),
  T("midnight-ink", "Midnight Ink", "dark", "#0b1220", "#111a2c", "#e2e8f0", "#94a3b8", "#60a5fa", "#a78bfa"),
  T("neon-arcade", "Neon Arcade", "dark", "#0d0221", "#170834", "#f8f8ff", "#b8a9d9", "#ff2a6d", "#05d9e8"),
  T("forest-floor", "Forest Floor", "dark", "#0f1a14", "#15241b", "#d8e8dc", "#8fa897", "#4ade80", "#a3e635"),
  T("desert-dusk", "Desert Dusk", "dark", "#2b1d16", "#36251c", "#f5e6d3", "#c2a88f", "#f59e0b", "#fb7185"),
  T("ocean-deep", "Ocean Deep", "dark", "#041c2c", "#08273d", "#d6f1ff", "#86b3cc", "#22d3ee", "#3b82f6"),
  T("rose-quartz", "Rose Quartz", "light", "#fff1f3", "#ffffff", "#3b1d24", "#8a5a66", "#e11d48", "#f472b6"),
  T("matcha", "Matcha", "light", "#eef5e9", "#ffffff", "#1f2d1b", "#5c6e56", "#65a30d", "#0d9488"),
  T("lavender-haze", "Lavender Haze", "light", "#f3f0ff", "#ffffff", "#2e1f4f", "#6d5f8f", "#7c3aed", "#db2777"),
  T("paper", "Paper", "light", "#faf8f3", "#fffdf8", "#222222", "#6b6b6b", "#b45309", "#0f766e"),
  T("terminal", "Terminal", "dark", "#000000", "#071007", "#33ff66", "#1fa344", "#33ff66", "#00cc44"),
  T("cyber-yellow", "Cyber Yellow", "dark", "#120c1f", "#1b1330", "#f4f1ff", "#a89cc4", "#fcee0a", "#00f0ff"),
  T("sakura-night", "Sakura Night", "dark", "#1d1418", "#281b21", "#fce7f3", "#c9a3b6", "#f9a8d4", "#fda4af"),
  T("ember", "Ember", "dark", "#140a05", "#1f1009", "#fde7d4", "#c49a7c", "#f97316", "#ef4444"),
  T("arctic", "Arctic", "light", "#eef6fb", "#ffffff", "#0f2433", "#4f6b7d", "#0284c7", "#06b6d4"),
  T("mocha", "Mocha", "dark", "#221a15", "#2c221c", "#efe3d6", "#b39d89", "#c08457", "#e0b084"),
  T("grape-soda", "Grape Soda", "dark", "#1a1033", "#231645", "#ede9fe", "#a99fd1", "#a855f7", "#f472b6"),
  T("lemonade", "Lemonade", "light", "#fffbe6", "#ffffff", "#2d2600", "#6f6533", "#ca8a04", "#16a34a"),
  T("slate", "Slate", "dark", "#1e232b", "#262c36", "#d5dbe3", "#8c96a5", "#94a3b8", "#38bdf8"),
  T("vaporwave", "Vaporwave", "dark", "#1b0f2e", "#25153f", "#ffd6f5", "#c49bc0", "#ff71ce", "#01cdfe"),
  T("retro-console", "Retro Console", "dark", "#2b2b2b", "#353535", "#e6e1cf", "#a8a392", "#e94f37", "#3f88c5"),
  T("mint-chip", "Mint Chip", "dark", "#0c1f1c", "#122a26", "#dcfce7", "#8cbfa6", "#34d399", "#f0abfc"),
  T("royal", "Royal", "dark", "#0b0f2e", "#12173d", "#f1f5ff", "#9ea6d6", "#fbbf24", "#6366f1"),
  T("blood-moon", "Blood Moon", "dark", "#0e0505", "#1a0909", "#f5dada", "#b88686", "#dc2626", "#fb7185"),
  T("seafoam", "Seafoam", "light", "#ecfdf8", "#ffffff", "#08332a", "#4b7369", "#0d9488", "#0ea5e9"),
  T("peach", "Peach", "light", "#fff4ec", "#ffffff", "#3a1f10", "#87644f", "#f97316", "#ec4899"),
  T("galaxy", "Galaxy", "dark", "#050816", "#0c1024", "#e0e7ff", "#959cc9", "#818cf8", "#f0abfc"),
  T("monochrome", "Monochrome", "dark", "#111111", "#1a1a1a", "#f5f5f5", "#9a9a9a", "#ffffff", "#9ca3af"),
  T("honey", "Honey", "dark", "#1c1404", "#281d07", "#fef3c7", "#c7b27a", "#f59e0b", "#fde047"),
  T("coral-reef", "Coral Reef", "dark", "#0a1a24", "#102531", "#e0f7fa", "#86b0bb", "#fb7185", "#2dd4bf"),
  T("fjord", "Fjord", "dark", "#2e3440", "#3b4252", "#e5e9f0", "#a7b0c0", "#88c0d0", "#a3be8c"),
  T("solar-flare", "Solar Flare", "dark", "#1a0b00", "#261200", "#fff1e0", "#c9a27c", "#ff9f1c", "#ff4040"),
];
export const THEME_BY_ID = new Map(THEMES.map((t) => [t.id, t]));
export const FREE_THEME_UNLOCKS = 10;
export const DEFAULT_THEME = "theme.dark";

/** Every cosmetic id with its kind, rarity and source, as seeded into public.cosmetics. */
/**
 * Profile tags (2026-12-15): short words shown next to the display name, like Discord's. VIP, Beta, Owner and
 * Co-owner tags come with the account and are always shown; the rest are earned by achievements (claimed like
 * reward banners) and people pick up to MAX_TAGS of them to show.
 */
export interface TagDef { id: string; name: string; rarity: Rarity; source: "reward"; color: string; unlock: string; note: string }
export const MAX_TAGS = 3;
const TG = (slug: string, name: string, rarity: Rarity, color: string, unlock: string, note: string): TagDef =>
  ({ id: `tag.${slug}`, name, rarity, source: "reward", color, unlock, note });
export const TAGS: TagDef[] = [
  TG("newbie", "Newbie", "common", "#94a3b8", "first", "Open the app for the first time."),
  TG("early-bird", "Early Bird", "common", "#fbbf24", "early", "10 minutes on Emerging."),
  TG("weekender", "Weekender", "common", "#f472b6", "weekend", "Use the app on 5 weekend days."),
  TG("collector", "Collector", "common", "#34d399", "collector", "Save 10 things."),
  TG("voice", "Voice", "common", "#60a5fa", "voice", "Send feedback."),
  TG("creator", "Creator", "common", "#fb7185", "link1", "Link one of your accounts in Performance."),
  TG("on-fire", "On Fire", "rare", "#f97316", "streak7", "Keep a 7-day streak."),
  TG("explorer", "Explorer", "rare", "#22d3ee", "explorer", "Visit 10 different pages."),
  TG("trendsetter", "Trendsetter", "rare", "#a78bfa", "level5", "Reach level 5."),
  TG("scout", "Scout", "rare", "#4ade80", "track10", "Track 10 accounts."),
  TG("power-user", "Power User", "epic", "#e879f9", "hundred", "50 hours in the app."),
  TG("oracle", "Oracle", "epic", "#8b7bff", "level10", "Reach level 10."),
  TG("unstoppable", "Unstoppable", "epic", "#ef4444", "streak30", "Keep a 30-day streak."),
  TG("legend", "Legend", "legendary", "#fde047", "level20", "Reach level 20."),
  TG("completionist", "Completionist", "legendary", "#ffffff", "all", "Unlock every other achievement."),
  // Follower milestones (2026-12-15)
  TG("youtuber", "YouTuber", "common", "#ef4444", "yt1", "Get your first YouTube subscriber."),
  TG("rising", "Rising", "common", "#fb923c", "yt50", "Reach 50 YouTube subscribers."),
  TG("crowd-pleaser", "Crowd Pleaser", "rare", "#f472b6", "yt500", "Reach 500 YouTube subscribers."),
  TG("1k-club", "1K Club", "epic", "#e5e7eb", "yt1k", "Reach 1,000 YouTube subscribers."),
  TG("headliner", "Headliner", "epic", "#facc15", "yt10k", "Reach 10,000 YouTube subscribers."),
  TG("superstar", "Superstar", "legendary", "#fde047", "yt100k", "Reach 100,000 YouTube subscribers."),
  TG("tiktoker", "TikToker", "common", "#25f4ee", "tt1", "Get your first TikTok follower."),
  TG("trending", "Trending", "rare", "#fe2c55", "tt100", "Reach 100 TikTok followers."),
  TG("viral", "Viral", "epic", "#a855f7", "tt1k", "Reach 1,000 TikTok followers."),
  TG("fan-favorite", "Fan Favorite", "epic", "#f0abfc", "tt10k", "Reach 10,000 TikTok followers."),
  TG("icon", "Icon", "legendary", "#fe2c55", "tt100k", "Reach 100,000 TikTok followers."),
];
export const TAG_BY_ID = new Map(TAGS.map((t) => [t.id, t]));

/**
 * Animated profile banner borders (2026-12-15): a ring drawn around the Lifetime profile header. 20 in the weekly
 * drop: every 7 days each person gets BORDER_DROP_SIZE random ones, never one from the drop before, kept forever.
 * Styles are CSS animations in the app (styles/global.css .bframe-*); colours match banners and themes by name.
 */
export type BorderStyle = "spin" | "pulse" | "shimmer" | "dash" | "neon" | "rainbow" | "breathe" | "comet";
export interface BorderDef { id: string; name: string; rarity: Rarity; source: "drop" | "reward"; style: BorderStyle; colors: [string, string, string]; note?: string; unlock?: string }
export const BORDER_DROP_SIZE = 4;
export const BORDER_DROP_DAYS = 7;
const BD = (slug: string, name: string, rarity: Rarity, style: BorderStyle, c1: string, c2: string, c3: string): BorderDef =>
  ({ id: `border.${slug}`, name, rarity, source: "drop", style, colors: [c1, c2, c3] });
export const DROP_BORDERS: BorderDef[] = [
  BD("neon-arcade", "Neon Arcade", "rare", "neon", "#ff2a6d", "#05d9e8", "#ff2a6d"),
  BD("galaxy-spin", "Galaxy Spin", "epic", "spin", "#8b7bff", "#f0abfc", "#22d3ee"),
  BD("vaporwave", "Vaporwave", "rare", "shimmer", "#ff71ce", "#01cdfe", "#b967ff"),
  BD("matcha", "Matcha", "common", "breathe", "#86efac", "#bef264", "#4ade80"),
  BD("carbonite", "Carbonite", "common", "dash", "#f66e0d", "#ffb347", "#3f3f46"),
  BD("midnight-ink", "Midnight Ink", "common", "pulse", "#60a5fa", "#a78bfa", "#1e3a8a"),
  BD("solar-flare", "Solar Flare", "epic", "comet", "#f97316", "#fde047", "#ef4444"),
  BD("aurora", "Aurora", "epic", "shimmer", "#34d399", "#22d3ee", "#a78bfa"),
  BD("prism", "Prism", "legendary", "rainbow", "#f43f5e", "#22d3ee", "#facc15"),
  BD("ember", "Ember", "rare", "neon", "#fb923c", "#ef4444", "#fbbf24"),
  BD("frostbite", "Frostbite", "rare", "breathe", "#e0f2fe", "#7dd3fc", "#38bdf8"),
  BD("royal", "Royal", "epic", "spin", "#fbbf24", "#a855f7", "#fde68a"),
  BD("coral-reef", "Coral Reef", "common", "pulse", "#fb7185", "#fdba74", "#2dd4bf"),
  BD("circuit", "Circuit", "rare", "dash", "#22d3ee", "#a3e635", "#0e7490"),
  BD("comet-trail", "Comet Trail", "legendary", "comet", "#ffffff", "#8b7bff", "#22d3ee"),
  BD("honey", "Honey", "common", "shimmer", "#fbbf24", "#f59e0b", "#fde68a"),
  BD("fjord", "Fjord", "common", "breathe", "#38bdf8", "#6366f1", "#94a3b8"),
  BD("toxic", "Toxic", "rare", "neon", "#a3e635", "#22c55e", "#d9f99d"),
  BD("sakura", "Sakura", "rare", "spin", "#f9a8d4", "#fbcfe8", "#f472b6"),
  BD("glitch", "Glitch", "epic", "rainbow", "#22d3ee", "#f472b6", "#a3e635"),
];
/** Reward borders from follower milestones (2026-12-15); `unlock` is the achievement id. Not in the weekly drop. */
const RB = (slug: string, name: string, rarity: Rarity, style: BorderStyle, c1: string, c2: string, c3: string, unlock: string, note: string): BorderDef =>
  ({ id: `border.${slug}`, name, rarity, source: "reward", style, colors: [c1, c2, c3], unlock, note });
export const REWARD_BORDERS: BorderDef[] = [
  RB("yt-ten", "Ten Subs", "common", "pulse", "#ef4444", "#fca5a5", "#7f1d1d", "yt10", "Reach 10 YouTube subscribers."),
  RB("yt-100", "Century Ring", "rare", "comet", "#ffffff", "#ef4444", "#fca5a5", "yt100", "Reach 100 YouTube subscribers."),
  RB("yt-10k", "Headliner", "epic", "rainbow", "#ef4444", "#facc15", "#f472b6", "yt10k", "Reach 10,000 YouTube subscribers."),
  RB("yt-100k", "Superstar", "legendary", "spin", "#fde047", "#ef4444", "#ffffff", "yt100k", "Reach 100,000 YouTube subscribers."),
  RB("tt-first", "First Wave", "common", "shimmer", "#25f4ee", "#fe2c55", "#ffffff", "tt1", "Get your first TikTok follower."),
  RB("tt-50", "Echo", "common", "breathe", "#25f4ee", "#fe2c55", "#a855f7", "tt50", "Reach 50 TikTok followers."),
  RB("tt-500", "Spotlight", "rare", "comet", "#fe2c55", "#25f4ee", "#ffffff", "tt500", "Reach 500 TikTok followers."),
  RB("tt-1k", "Viral Ring", "epic", "neon", "#fe2c55", "#25f4ee", "#fe2c55", "tt1k", "Reach 1,000 TikTok followers."),
  RB("tt-100k", "Icon Halo", "legendary", "rainbow", "#25f4ee", "#fe2c55", "#fde047", "tt100k", "Reach 100,000 TikTok followers."),
];
export const BORDERS: BorderDef[] = [...DROP_BORDERS, ...REWARD_BORDERS];
export const BORDER_BY_ID = new Map<string, BorderDef>(BORDERS.map((b) => [b.id, b]));

/**
 * Animated profile picture frames (2026-12-16): a ring around the round picture, earned with achievements (claimed
 * like reward borders). VIP and Beta testers get their own exclusive frames while they have that status; the owner
 * and co-owners have every frame through their role.
 */
export type FrameStyle = "halo" | "orbit" | "flame" | "sparkle" | "ripple" | "gear" | "glitch" | "aurora" | "crown" | "circuit";
export interface FrameDef { id: string; name: string; rarity: Rarity; source: "reward" | "special"; style: FrameStyle; colors: [string, string]; note: string; unlock?: string; exclusive?: "vip" | "beta" }
const FR = (slug: string, name: string, rarity: Rarity, style: FrameStyle, c1: string, c2: string, unlock: string, note: string): FrameDef =>
  ({ id: `frame.${slug}`, name, rarity, source: "reward", style, colors: [c1, c2], unlock, note });
const FX = (slug: string, name: string, style: FrameStyle, c1: string, c2: string, exclusive: "vip" | "beta"): FrameDef =>
  ({ id: `frame.${slug}`, name, rarity: "special", source: "special", style, colors: [c1, c2], exclusive, note: exclusive === "vip" ? "VIP only." : "Beta testers only." });
export const FRAMES: FrameDef[] = [
  FR("first-light", "First Light", "common", "halo", "#e0e7ff", "#a5b4fc", "first", "Open the app for the first time."),
  FR("weekend-glow", "Weekend Glow", "common", "halo", "#f9a8d4", "#f472b6", "weekend", "Use the app on 5 weekend days."),
  FR("bookmark", "Bookmark Ring", "common", "gear", "#6ee7b7", "#059669", "collector", "Save 10 things."),
  FR("echo", "Echo", "common", "ripple", "#93c5fd", "#3b82f6", "voice", "Send feedback."),
  FR("linked", "Linked", "common", "orbit", "#fda4af", "#fb7185", "link1", "Link one of your accounts in Performance."),
  FR("play-ring", "Play Ring", "common", "orbit", "#ef4444", "#fecaca", "yt1", "Get your first YouTube subscriber."),
  FR("duet", "Duet", "common", "glitch", "#25f4ee", "#fe2c55", "tt1", "Get your first TikTok follower."),
  FR("ember", "Ember", "rare", "flame", "#fb923c", "#facc15", "streak7", "Keep a 7-day streak."),
  FR("compass", "Compass", "rare", "gear", "#67e8f9", "#0891b2", "explorer", "Visit 10 different pages."),
  FR("starlight", "Starlight", "rare", "sparkle", "#c4b5fd", "#fde68a", "level5", "Reach level 5."),
  FR("radar", "Radar", "rare", "ripple", "#4ade80", "#166534", "track10", "Track 10 accounts."),
  FR("nebula", "Nebula", "epic", "aurora", "#8b5cf6", "#ec4899", "level10", "Reach level 10."),
  FR("blaze", "Blaze", "epic", "flame", "#ef4444", "#f97316", "streak30", "Keep a 30-day streak."),
  FR("overclock", "Overclock", "epic", "glitch", "#a3e635", "#22d3ee", "hundred", "50 hours in the app."),
  FR("red-carpet", "Red Carpet", "epic", "halo", "#ef4444", "#fde047", "yt1k", "Reach 1,000 YouTube subscribers."),
  FR("spotlight", "Spotlight Halo", "epic", "aurora", "#25f4ee", "#fe2c55", "tt10k", "Reach 10,000 TikTok followers."),
  FR("supernova", "Supernova", "legendary", "sparkle", "#fde047", "#f97316", "level20", "Reach level 20."),
  FR("everything", "Everything", "legendary", "orbit", "#ffffff", "#fde047", "all", "Unlock every other achievement."),
  FX("vip-crown", "VIP Crown", "crown", "#fbbf24", "#fde68a", "vip"),
  FX("vip-gold", "Gold Halo", "halo", "#f59e0b", "#fef3c7", "vip"),
  FX("beta-circuit", "Beta Circuit", "circuit", "#22d3ee", "#a78bfa", "beta"),
  FX("beta-glitch", "Beta Glitch", "glitch", "#a78bfa", "#22d3ee", "beta"),
];
export const FRAME_BY_ID = new Map<string, FrameDef>(FRAMES.map((f) => [f.id, f]));

export function cosmeticRows(): { id: string; kind: CosmeticKind; name: string; rarity: Rarity; source: CosmeticSource }[] {
  return [
    ...BANNERS.map((b) => ({ id: b.id, kind: "banner" as const, name: b.name, rarity: b.rarity, source: b.source })),
    ...THEMES.map((t) => ({ id: t.id, kind: "theme" as const, name: t.name, rarity: (t.source === "free" ? "common" : "rare") as Rarity, source: t.source })),
    ...TAGS.map((t) => ({ id: t.id, kind: "tag" as const, name: t.name, rarity: t.rarity, source: t.source })),
    ...BORDERS.map((b) => ({ id: b.id, kind: "border" as const, name: b.name, rarity: b.rarity, source: b.source })),
    ...FRAMES.map((f) => ({ id: f.id, kind: "frame" as const, name: f.name, rarity: f.rarity, source: f.source })),
  ];
}

/** Days between banner drops. */
export const DROP_DAYS = 5;
export const DROP_SIZE = 5;
