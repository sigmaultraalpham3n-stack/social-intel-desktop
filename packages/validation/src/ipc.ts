import { z } from "zod";
import { isSafeExternalUrl } from "./url";
import { adminIpcSchemas, type AdminIpcResponses } from "./admin";
import { rolloutIpcSchemas, type RolloutIpcResponses } from "./rollout";
import { PLATFORM_IDS, CONTENT_TYPES, TRACKABLE_PLATFORMS, parseAccountInput } from "@sid/shared";

export const dataQuerySchema = z.discriminatedUnion("view", [
  z.object({
    view: z.literal("items"),
    platform: z.enum(PLATFORM_IDS).optional(),
    contentTypes: z.array(z.enum(CONTENT_TYPES)).max(12).optional(),
    stage: z.enum(["emerging", "early", "established"]).optional(),
    genre: z.string().regex(/^[a-z0-9-]{1,40}$/).optional(),
    search: z.string().max(100).optional(),
    limit: z.number().int().min(1).max(500).optional(),
  }).strict(),
  z.object({ view: z.literal("creators"), platform: z.enum(PLATFORM_IDS).optional(), limit: z.number().int().min(1).max(500).optional() }).strict(),
  z.object({
    view: z.literal("topics"),
    platform: z.enum(PLATFORM_IDS).optional(),
    stage: z.enum(["emerging", "early", "established"]).optional(),
    limit: z.number().int().min(1).max(500).optional(),
  }).strict(),
  z.object({ view: z.literal("genres") }).strict(),
  z.object({ view: z.literal("status") }).strict(),
  z.object({ view: z.literal("own") }).strict(),
  z.object({ view: z.literal("own_video"), itemId: z.string().uuid() }).strict(),
  z.object({ view: z.literal("item_history"), itemId: z.string().uuid() }).strict(),
  z.object({ view: z.literal("topic_history"), topicId: z.string().uuid() }).strict(),
  z.object({ view: z.literal("saved") }).strict(),
  z.object({ view: z.literal("alerts"), limit: z.number().int().min(1).max(500).optional() }).strict(),
  z.object({ view: z.literal("tracked") }).strict(),
  z.object({
    view: z.literal("highlights"),
    platform: z.enum(TRACKABLE_PLATFORMS).optional(),
    trackedOnly: z.boolean().optional(),
    limit: z.number().int().min(1).max(500).optional(),
  }).strict(),
]);
export type DataQuery = z.infer<typeof dataQuerySchema>;

/**
 * owner: full control. co_owner: the owner's powers, and manages members (not co-owners). viewer: a member (own saved
 * items, tracked accounts, Performance, alerts and local settings; reads the shared trend data). pending: asked for
 * access and waits for approval. none: signed in without access.
 */
export type UserRole = "owner" | "co_owner" | "viewer" | "pending" | "none";
export type PersonRole = "member" | "co_owner";
export const isAdminRole = (r: UserRole | null | undefined): boolean => r === "owner" || r === "co_owner";

export interface AuthStatus {
  configured: boolean;
  signedIn: boolean;
  email: string | null;
  /** Null when signed out. */
  role: UserRole | null;
}

/** One view-only login, as the owner sees it in Settings (usage comes from the synced usage tables, 000025). */
export interface ViewerSummary {
  userId: string;
  email: string;
  /** Optional nickname the owner gave them. */
  name: string | null;
  role: PersonRole;
  addedAt: string;
  lastSignInAt: string | null;
  /** Last time their app was in use (window focused). Null until their app has synced once (app 0.1.8+). */
  lastUsedAt: string | null;
  activeMinutes: number;
  activeMinutes7d: number;
  daysUsed: number;
  launches: number;
  saved: number;
}
export interface ViewerSavedItem { entityType: string; createdAt: string; label: string | null; platform: string | null; url: string | null }
export interface ViewerDetails {
  days: UsageDay[];
  pages: { page: string; seconds: number }[];
  saved: ViewerSavedItem[];
  alertsTotal: number;
  alertsUnread: number;
  firstUsed: string | null;
}
/** The signed-in login's lifetime numbers kept in the cloud (my_lifetime). Null values are "Not available". */
export interface CloudLifetime {
  days: UsageDay[];
  pages: Record<string, number>;
  saved: number | null;
  alerts: number | null;
  feedback: number | null;
  memberSince: string | null;
  itemsCollected: number | null;
  creatorsSeen: number | null;
  trackedAccounts: number | null;
  linkedAccounts: number | null;
  watchlist: number | null;
  savedFilters: number | null;
}

/** The signed-in person's profile, banners and themes (my_profile). Null before the backend update or for waiting logins. */
export interface MyProfile {
  username: string | null;
  /** The unique @ handle, without the @ (null before the backend update). */
  handle: string | null;
  /** When the @ may be changed again; null = now. */
  nextHandleChangeAt: string | null;
  usernameChangedAt: string | null;
  /** When the person may change their username again; null = now (or VIP). */
  nextUsernameChangeAt: string | null;
  /** Small data URL, or null. */
  avatar: string | null;
  /** Earned tags shown next to the name, in order (up to 3). */
  tags: string[];
  bannerId: string | null;
  /** VIP photo banner (data URL) and whether it's worn instead of bannerId. */
  customBanner: string | null;
  customBannerOn: boolean;
  /** Animated border around the profile header, and this week's free border drop. */
  borderId: string | null;
  /** Animated profile picture frame being worn (null = none, or no longer owned). */
  frameId?: string | null;
  borderDrop: { borderIds: string[]; startedAt: string; nextAt: string };
  themeId: string | null;
  isVip: boolean;
  isBeta: boolean;
  /** Owner or co-owner: every cosmetic and benefit comes with the role. */
  perksByRole: boolean;
  inventory: { itemId: string; kind: "banner" | "theme" | "tag" | "border" | "frame"; source: string; grantedAt: string }[];
  drop: { bannerIds: string[]; startedAt: string; nextAt: string };
  /** Theme unlocks still free to use (null = VIP, all themes open). */
  themeUnlocksLeft: number | null;
}
/** Result of a profile change: the reason it was refused (null = done) and the profile after it. */
export interface ProfileActResult { error: string | null; profile: MyProfile | null }

/** Someone who asked for access from the sign-in screen and waits for approval. */
export interface AccessRequest { userId: string; email: string; name: string | null; note: string | null; createdAt: string }

/** Result of adding a tracked account: the first lookup runs straight away. */
export interface TrackedAddResult { id: string; status: "pending" | "active" | "not_found" | "error"; displayName: string | null; error: string | null }

export type Row = Record<string, unknown>;
export type DataResult =
  | { view: "items" | "creators" | "topics" | "genres"; rows: Row[] }
  | { view: "status"; jobs: Row[]; counts: Row[]; budget: Row[]; flags: Row[] }
  | { view: "own"; accounts: Row[]; history: Row[]; content: Row[]; link: { youtubeHandle: string | null; youtubeError: string | null } }
  | { view: "own_video"; history: Row[]; retention: { at: number; ratio: number; relative: number | null }[] | null; retentionAt: string | null }
  | { view: "item_history"; scores: Row[]; observations: Row[] }
  | { view: "topic_history"; rows: Row[] }
  | { view: "saved"; rows: Row[] }
  | { view: "alerts"; rows: Row[]; unread: number }
  | { view: "tracked"; accounts: Row[]; items: Row[]; highlights: Row[]; history: Row[] }
  | { view: "highlights"; rows: Row[] };

export const SAVED_ENTITY_TYPES = ["item", "topic", "creator"] as const;
export type SavedEntityType = (typeof SAVED_ENTITY_TYPES)[number];

/** Preferences kept on this PC (not in the database). */
export const localSettingsSchema = z.object({
  closeToTray: z.boolean(),
  startWithWindows: z.boolean(),
  desktopAlerts: z.boolean(),
  /** 1 = every alert, 2 = medium and high, 3 = high only. */
  minImportance: z.number().int().min(1).max(3),
  /** Open in true full screen (F11 style, no window frame or taskbar). */
  fullscreen: z.boolean(),
  /** Morning Windows pop-up with the top 5 breakouts. */
  dailyDigest: z.boolean(),
  /** Local hour (0-23) the morning digest is shown at, or the first time the app runs after it. */
  digestHour: z.number().int().min(0).max(23),
  /** Windows pop-up when a tracked account goes live. */
  liveAlerts: z.boolean(),
  /** Monday pop-up pointing to the Weekly Recap page. */
  weeklyRecap: z.boolean(),
}).strict();
export type LocalSettings = z.infer<typeof localSettingsSchema>;
export const SCHEDULED_JOBS = ["collect-youtube", "collect-youtube-feeds", "collect-twitch", "collect-own"] as const;
export type ScheduledJob = (typeof SCHEDULED_JOBS)[number];
export interface JobSchedule { job: ScheduledJob; everyMinutes: number; options: number[]; cron: string | null }
/** `early`: this version isn't out for everyone yet (beta testers, hand-picked people, owner and co-owners). */
export interface UpdateInfo { current: string; available: boolean; version: string | null; reason: string | null; early?: boolean }
export interface BudgetCap { scope: string; capUsd: number; spentUsd: number }
/** One day of app use on this PC, counted by the main process once a minute. */
export interface UsageDay { date: string; openMinutes: number; activeMinutes: number; launches: number }
/** Running totals on this PC that, unlike `days`, are never trimmed. */
export interface UsageLifetime { since: string; openMinutes: number; activeMinutes: number; launches: number }
/**
 * Where Trendscope shows up on this PC (2026-12-16). null = couldn't tell (not Windows, or a folder Windows hides).
 * Windows doesn't let apps pin themselves to the taskbar, so `pinned` is only read, never set.
 */
export interface ShortcutStatus { desktop: boolean | null; startMenu: boolean | null; pinned: boolean | null }

export interface UsageInfo {
  days: UsageDay[];
  lifetime: UsageLifetime;
  /** Focused seconds not yet counted as a whole active minute (0-59). Optional for older main processes. */
  pendingActiveSeconds?: number;
  /** Live resource use of every Trendscope process together. Null when Electron can't report it. */
  memoryMb: number | null;
  cpuPercent: number | null;
  processes: number;
  uptimeMinutes: number;
}
export const FEEDBACK_KINDS = ["idea", "bug", "other"] as const;
export type FeedbackKind = (typeof FEEDBACK_KINDS)[number];
/** emailed: the email went out. saved: stored in the database, email not set up or failed (it will be in the list). */
export interface FeedbackResult { id: number; status: "emailed" | "saved"; subject: string }

/** Last Discover reset (owner / co-owner only). `by` is a name, "Owner" or an email. */
export interface DiscoverResetInfo { at: string; by: string | null; items: number | null; topics: number | null }
/** collecting = false when cloud collection is paused (nothing refills until it's resumed). */
export interface DiscoverResetResult { at: string; items: number; topics: number; collecting: boolean }

export const ALERT_KINDS = ["new_emerging", "rapid_growth", "saved_topic"] as const;
export type AlertKind = (typeof ALERT_KINDS)[number];

/**
 * Every IPC channel the renderer may call, with its request schema.
 * The main process rejects any channel not listed here and any payload that fails validation.
 */
export const ipcSchemas = {
  "app:get-info": z.undefined(),
  "shell:open-external": z.object({
    url: z.string().refine(isSafeExternalUrl, { message: "Only http(s) URLs are allowed" }),
  }),
  "auth:status": z.undefined(),
  "auth:sign-in": z.object({ email: z.string().email().max(254), password: z.string().min(1).max(200) }).strict(),
  "auth:sign-out": z.undefined(),
  "data:query": dataQuerySchema,
  "own:connect-tiktok": z.undefined(),
  "own:connect-youtube": z.undefined(),
  "saved:set": z.object({ entityType: z.enum(SAVED_ENTITY_TYPES), entityId: z.string().uuid(), saved: z.boolean() }).strict(),
  "saved:list-ids": z.undefined(),
  "alerts:mark-read": z.object({ ids: z.array(z.number().int().positive()).max(500).optional() }).strict(),
  "alerts:rules": z.undefined(),
  "alerts:set-rule": z.object({ kind: z.enum(ALERT_KINDS), enabled: z.boolean() }).strict(),
  "settings:get": z.undefined(),
  "settings:set": localSettingsSchema.partial().strict(),
  "monitoring:get": z.undefined(),
  "monitoring:set": z.object({ enabled: z.boolean() }).strict(),
  "discover:reset-info": z.undefined(),
  // The confirm word is checked here too, so a stray call can't wipe Discover.
  "discover:reset": z.object({ confirm: z.literal("RESET") }).strict(),
  "schedule:get": z.undefined(),
  "schedule:set": z.object({ job: z.enum(SCHEDULED_JOBS), everyMinutes: z.number().int().min(30).max(1440) }).strict(),
  "update:check": z.undefined(),
  "update:install": z.undefined(),
  "viewer:list": z.undefined(),
  // Passwords go straight to Supabase Auth through an owner-only Edge Function; they are never logged or stored by the app.
  "viewer:create": z.object({
    email: z.string().email().max(254), password: z.string().min(10).max(72), name: z.string().trim().max(40).optional(),
    role: z.enum(["member", "co_owner"]).optional(),
    beta: z.boolean().optional(), vip: z.boolean().optional(),
  }).strict(),
  "viewer:set-role": z.object({ userId: z.string().uuid(), role: z.enum(["member", "co_owner"]) }).strict(),
  "access:request": z.object({
    email: z.string().email().max(254), password: z.string().min(10).max(72),
    name: z.string().trim().min(1).max(40), note: z.string().trim().max(300).optional(),
  }).strict(),
  "access:list": z.undefined(),
  "access:decide": z.object({ userId: z.string().uuid(), approve: z.boolean(), role: z.enum(["member", "co_owner"]).optional() }).strict(),
  "own:link-youtube": z.object({ handle: z.string().trim().max(120).nullable() }).strict(),
  "own:refresh": z.undefined(),
  "own:disconnect": z.object({ accountId: z.string().uuid() }).strict(),
  "viewer:remove": z.object({ userId: z.string().uuid() }).strict(),
  "viewer:set-password": z.object({ userId: z.string().uuid(), password: z.string().min(10).max(72) }).strict(),
  "viewer:details": z.object({ userId: z.string().uuid() }).strict(),
  "usage:sync": z.object({ pages: z.record(z.string().regex(/^[a-z0-9-]{1,40}$/), z.number().int().min(0).max(1e10)) }).strict()
    .refine((v) => Object.keys(v.pages).length <= 80, { message: "Too many pages" }),
  "lifetime:get": z.undefined(),
  "profile:get": z.undefined(),
  "profile:act": z.discriminatedUnion("action", [
    z.object({ action: z.literal("username"), name: z.string().trim().min(1).max(12) }).strict(),
    z.object({ action: z.literal("handle"), name: z.string().trim().regex(/^@?[A-Za-z0-9._-]{3,16}$/) }).strict(),
    // A data URL of a picture the app has already shrunk to 160 x 160.
    z.object({ action: z.literal("avatar"), data: z.string().max(200_000).regex(/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/).nullable() }).strict(),
    z.object({ action: z.literal("banner"), id: z.string().regex(/^banner\.[a-z0-9-]{1,30}$/).nullable() }).strict(),
    z.object({ action: z.literal("unlock-theme"), id: z.string().regex(/^theme\.[a-z0-9-]{1,30}$/) }).strict(),
    z.object({ action: z.literal("theme"), id: z.string().regex(/^theme\.[a-z0-9-]{1,30}$/).nullable() }).strict(),
    z.object({ action: z.literal("claim"), ids: z.array(z.string().regex(/^(banner|tag|border|frame)\.[a-z0-9-]{1,30}$/)).max(50) }).strict(),
    z.object({ action: z.literal("custom-banner"), mode: z.enum(["upload", "wear", "off", "remove"]),
      data: z.string().max(400_000).regex(/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/).optional() }).strict(),
    z.object({ action: z.literal("border"), id: z.string().regex(/^border\.[a-z0-9-]{1,30}$/).nullable() }).strict(),
    z.object({ action: z.literal("frame"), id: z.string().regex(/^frame\.[a-z0-9-]{1,30}$/).nullable() }).strict(),
    z.object({ action: z.literal("tags"), ids: z.array(z.string().regex(/^tag\.[a-z0-9-]{1,30}$/)).max(3) }).strict(),
  ]),
  "tracked:add": z.object({
    platform: z.enum(TRACKABLE_PLATFORMS),
    input: z.string().trim().min(2).max(200),
  }).strict().refine((v) => parseAccountInput(v.platform, v.input) !== null, { message: "Not a handle, channel link or channel id for that platform" }),
  "tracked:remove": z.object({ id: z.string().uuid() }).strict(),
  "tracked:refresh": z.object({ id: z.string().uuid().optional() }).strict(),
  "window:fullscreen": z.object({ on: z.boolean().optional() }).strict(),
  "usage:get": z.undefined(),
  "shortcuts:status": z.undefined(),
  "shortcuts:add-desktop": z.undefined(),
  "digest:now": z.undefined(),
  "feedback:send": z.object({
    kind: z.enum(FEEDBACK_KINDS),
    message: z.string().trim().min(5).max(4000),
    name: z.string().trim().max(80).optional(),
  }).strict(),
  "budget:get": z.undefined(),
  // $20 is the project's hard ceiling; the database enforces it again.
  "budget:set": z.object({ scope: z.string().regex(/^[a-z0-9_-]{1,30}$/), capUsd: z.number().min(0).max(20) }).strict(),
  ...adminIpcSchemas,
  ...rolloutIpcSchemas,
} as const;

export type IpcChannel = keyof typeof ipcSchemas;
export type IpcRequest<C extends IpcChannel> = z.infer<(typeof ipcSchemas)[C]>;

export interface AppInfo {
  version: string;
  platform: string;
  electron: string;
}

export interface IpcResponses extends AdminIpcResponses, RolloutIpcResponses {
  "app:get-info": AppInfo;
  "shell:open-external": { opened: boolean };
  "auth:status": AuthStatus;
  "auth:sign-in": AuthStatus;
  "auth:sign-out": AuthStatus;
  "data:query": DataResult;
  "own:connect-tiktok": { opened: boolean };
  "own:connect-youtube": { opened: boolean };
  "saved:set": { saved: boolean };
  "saved:list-ids": string[];
  "alerts:mark-read": { updated: number };
  "alerts:rules": Record<AlertKind, boolean>;
  "alerts:set-rule": Record<AlertKind, boolean>;
  "settings:get": LocalSettings;
  "settings:set": LocalSettings;
  "monitoring:get": { enabled: boolean };
  "monitoring:set": { enabled: boolean };
  "discover:reset-info": DiscoverResetInfo | null;
  "discover:reset": DiscoverResetResult;
  "schedule:get": JobSchedule[];
  "schedule:set": JobSchedule[];
  "update:check": UpdateInfo;
  "update:install": { started: boolean };
  "window:fullscreen": { on: boolean };
  "usage:get": UsageInfo;
  "shortcuts:status": ShortcutStatus;
  "shortcuts:add-desktop": ShortcutStatus;
  "digest:now": { shown: boolean };
  "feedback:send": FeedbackResult;
  "budget:get": BudgetCap[];
  "budget:set": BudgetCap[];
  "tracked:add": TrackedAddResult;
  "tracked:remove": { removed: boolean };
  "tracked:refresh": { started: boolean };
  "viewer:list": ViewerSummary[];
  "viewer:create": ViewerSummary[];
  "viewer:remove": ViewerSummary[];
  "viewer:set-password": { changed: boolean };
  "viewer:set-role": ViewerSummary[];
  "access:request": { requested: boolean };
  "access:list": AccessRequest[];
  "access:decide": AccessRequest[];
  "own:link-youtube": { handle: string | null };
  "own:refresh": { status: string };
  "own:disconnect": { removed: boolean };
  "viewer:details": ViewerDetails | null;
  "usage:sync": { synced: boolean };
  "lifetime:get": CloudLifetime | null;
  "profile:get": MyProfile | null;
  "profile:act": ProfileActResult;
}

export const IPC_CHANNELS = Object.keys(ipcSchemas) as IpcChannel[];

export function parseIpcRequest<C extends IpcChannel>(channel: C, payload: unknown): IpcRequest<C> {
  return ipcSchemas[channel].parse(payload) as IpcRequest<C>;
}
