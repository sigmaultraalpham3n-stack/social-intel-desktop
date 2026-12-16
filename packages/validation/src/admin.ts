import { z } from "zod";
import { normalizeSocial } from "@sid/shared";

/**
 * Owner and co-owner tools: Records tab, strikes, VIP and beta (migration 000050). These channels are merged into
 * ipcSchemas / IpcResponses in ipc.ts. The database checks every call again; these types only shape the data.
 */

/** One person in the Records tab. Null values are shown as "Not available". Passwords are never included. */
export interface PersonRecord {
  userId: string;
  email: string;
  role: "owner" | "co_owner" | "member" | "pending";
  name: string | null;
  /** Current username and every username they have had (oldest first); null / [] before profiles exist. */
  username: string | null;
  usernames: string[];
  /** Their unique @ handle (no @); null before the handles migration. */
  handle: string | null;
  joinedAt: string;
  approvedAt: string | null;
  addedBy: string | null;
  lastSignInAt: string | null;
  lastUsedAt: string | null;
  activeMinutes: number;
  daysUsed: number;
  requestNote: string | null;
  isVip: boolean;
  /** Paid, VIP not granted yet: show a "+" next to them. */
  vipPending: boolean;
  vipPaidAt: string | null;
  vipGrantedAt: string | null;
  vipGrantedBy: string | null;
  vipCancelledAt: string | null;
  isBeta: boolean;
  strikes: number;
  note: string | null;
  /** May the signed-in admin change this person (owner: anyone; co-owner: members and requests). */
  canManage: boolean;
  /** Owner or co-owner: VIP, beta and every cosmetic come with the role (migration 000080). */
  perksByRole: boolean;
  /** The owner's account, seen by anyone but the owner: nobody else can change it. */
  locked: boolean;
  trackedAccounts: number;
  youtube: string | null;
  saved: number;
  feedback: number;
  logCount: number;
}
export interface RemovedRecord { userId: string; email: string | null; removedAt: string; removedBy: string | null; action: "remove" | "deny" }
export interface Records { people: PersonRecord[]; removed: RemovedRecord[] }
export interface AdminLogEntry { id: number; at: string; actor: string | null; targetId: string | null; target: string | null; action: string; detail: Record<string, unknown> }
/** The signed-in person's own VIP / beta state. */
export interface MyStatus { isVip: boolean; vipPending: boolean; isBeta: boolean; vipPaidAt: string | null; vipCancelledAt: string | null; /** VIP and beta come with being the owner or a co-owner. */ byRole: boolean }

/** A message from the owner or a co-owner, as the person sees it on their Overview. */
export interface InboxMessage { id: number; createdAt: string; from: string | null; kind: "broadcast" | "direct" | "rename"; title: string; body: string; seenBefore: boolean }
/** A sent message, as admins see it (with how many people have seen it). */
export interface SentMessage {
  id: number; createdAt: string; from: string | null; kind: "broadcast" | "direct" | "rename"; targetId: string | null; target: string | null;
  title: string; body: string; endedAt: string | null; seen: number; dismissed: number; audience: number;
}

/** One item in a person's inventory, as admins see it (revoked items stay listed so they can be given back). */
export interface InventoryEntry {
  itemId: string; kind: "banner" | "theme" | "tag" | "border" | "frame"; source: string; name: string; rarity: string;
  grantedAt: string; grantedBy: string | null; revokedAt: string | null; revokedBy: string | null;
}
export interface AdminInventory {
  items: InventoryEntry[]; bannerId: string | null; themeId: string | null; canManage: boolean;
  /** Owner or co-owner: they have every banner and theme through their role, now and later. */
  perksByRole: boolean;
  /** How many banners and non-free themes exist. */
  catalogSize: number;
}
/** Result of giving many items to many people at once. */
export interface BulkGiveResult {
  /** People who got at least one new item, and how many items were handed out in all. */
  people: number; given: number;
  /** Person + item pairs left alone because they already had it. */
  alreadyHad: number;
  skipped: { userId: string; reason: "owner" | "has_everything" | "not_allowed" }[];
}

/** The Get VIP button: null paymentLink = no button yet (no payment provider set up). */
export interface VipOffer { paymentLink: string | null; manageLink: string | null; priceCents: number }
export interface VipPayment {
  id: number; at: string; userId: string | null; email: string | null; username: string | null;
  kind: "paid" | "renewed" | "cancelled" | "refunded"; amountCents: number | null; currency: string | null; matched: boolean; provider: string;
}
/** Discord card and Feedback note: null discordInvite = nothing Discord-related is shown (the server isn't set up yet). */
export interface CommunityLinks {
  discordInvite: string | null;
  /** Owner-set public pages shown on the sign-in screen (null = hidden). Shapes in @sid/shared social.ts. */
  tiktok: string | null; youtube: string | null; instagram: string | null;
}
/** A Discord invite link (discord.gg/... or discord.com/invite/...), or "" to clear it. Matches the database check. */
export const DISCORD_INVITE_RE = /^https:\/\/(discord\.gg|(www\.)?discord\.com\/invite)\/[A-Za-z0-9-]{2,40}$/;
/** Accepts what people paste ("discord.gg/abc", "http://discord.gg/abc/") and returns the https form, or null if it isn't an invite. */
export function normalizeDiscordInvite(raw: string): string | null {
  let v = raw.trim().replace(/\/+$/, "");
  if (v === "") return "";
  if (!/^https?:\/\//i.test(v)) v = `https://${v}`;
  v = v.replace(/^http:\/\//i, "https://").replace(/^https:\/\/(www\.)?(discord\.gg|discord\.com)/i, (_m, w: string | undefined, host: string) => `https://${w ? "www." : ""}${host.toLowerCase()}`);
  return DISCORD_INVITE_RE.test(v) ? v : null;
}
const discordInvite = z.string().trim().max(100).refine((v) => v === "" || DISCORD_INVITE_RE.test(v), { message: "Paste a Discord invite link, like https://discord.gg/AbC123" });
const httpsLink = z.string().trim().max(300).refine((v) => v === "" || /^https:\/\/[A-Za-z0-9.-]+\/[A-Za-z0-9/_.?=&%-]*$/.test(v), { message: "Paste the full https:// link" });

const userId = z.string().uuid();
const itemId = z.string().regex(/^(banner|theme|tag|border|frame)\.[a-z0-9-]{1,40}$/);

export const adminIpcSchemas = {
  "admin:records": z.undefined(),
  "admin:log": z.object({ userId: userId.optional(), limit: z.number().int().min(1).max(1000).optional() }).strict(),
  "admin:set-flags": z.object({ userId, vip: z.boolean().optional(), beta: z.boolean().optional() }).strict()
    .refine((x) => x.vip !== undefined || x.beta !== undefined, { message: "Nothing to change" }),
  "admin:strike": z.object({ userId, delta: z.number().int().min(-10).max(10).refine((n) => n !== 0), reason: z.string().trim().max(300).optional() }).strict(),
  "admin:set-note": z.object({ userId, note: z.string().max(1000) }).strict(),
  "me:status": z.undefined(),
  "admin:messages": z.undefined(),
  "admin:send-message": z.object({ userId: userId.nullable(), title: z.string().trim().min(1).max(80), body: z.string().trim().min(1).max(1000) }).strict(),
  "admin:end-message": z.object({ id: z.number().int().positive() }).strict(),
  "me:messages": z.undefined(),
  "me:dismiss-message": z.object({ id: z.number().int().positive() }).strict(),
  "admin:set-handle": z.object({ userId, handle: z.string().trim().transform((s) => s.replace(/^@/, "")).pipe(z.string().min(3).max(16).regex(/^[A-Za-z0-9._-]+$/)), message: z.string().trim().min(1).max(500) }).strict(),
  "admin:rename": z.object({ userId, name: z.string().trim().min(3).max(12).regex(/^[A-Za-z0-9._-]+$/), message: z.string().trim().min(1).max(500) }).strict(),
  "admin:inventory": z.object({ userId }).strict(),
  "admin:give-item": z.object({ userId, itemId }).strict(),
  "admin:take-item": z.object({ userId, itemId }).strict(),
  "admin:bulk-give": z.object({ userIds: z.array(userId).min(1).max(500), itemIds: z.array(itemId).min(1).max(500) }).strict(),
  "vip:offer": z.undefined(),
  "vip:checkout": z.undefined(),
  "vip:manage": z.undefined(),
  "admin:vip-links": z.object({ paymentLink: httpsLink, manageLink: httpsLink }).strict(),
  "admin:vip-payments": z.object({ userId: userId.optional() }).strict(),
  "community:links": z.undefined(),
  "community:open-discord": z.undefined(),
  "admin:discord-invite": z.object({ link: discordInvite }).strict(),
  "admin:social-link": z.object({ platform: z.enum(["discord", "tiktok", "youtube", "instagram"]), link: z.string().trim().max(120) }).strict()
    .refine((r) => normalizeSocial(r.platform, r.link) === r.link, { message: "Paste the full link to that page" }),
  "community:open-social": z.object({ platform: z.enum(["discord", "tiktok", "youtube", "instagram"]) }).strict(),
  "downtime:status": z.undefined(),
  "admin:set-downtime": z.object({
    feature: z.string().regex(/^[a-z][a-z0-9.-]{0,59}$/),
    on: z.boolean(),
    note: z.string().trim().max(500).optional(),
    label: z.string().trim().max(80).optional(),
  }).strict(),
  "admin:downtime-history": z.undefined(),
} as const;

/** What's paused right now (Downtime). isAdmin = this login can see past the cover and change pauses. */
export interface DowntimeStatus {
  isAdmin: boolean;
  paused: { feature: string; note: string | null; since: string; by: string | null }[];
}

export interface AdminIpcResponses {
  "admin:records": Records;
  "admin:log": AdminLogEntry[];
  "admin:set-flags": Records;
  "admin:strike": { strikes: number };
  "admin:set-note": { saved: boolean };
  "me:status": MyStatus | null;
  "admin:messages": SentMessage[];
  "admin:send-message": SentMessage[];
  "admin:end-message": SentMessage[];
  "me:messages": InboxMessage[];
  "me:dismiss-message": InboxMessage[];
  "admin:rename": { username: string };
  "admin:set-handle": { handle: string };
  "admin:inventory": AdminInventory;
  "admin:give-item": AdminInventory;
  "admin:take-item": AdminInventory;
  "admin:bulk-give": BulkGiveResult;
  "vip:offer": VipOffer | null;
  "vip:checkout": { opened: boolean };
  "vip:manage": { opened: boolean };
  "admin:vip-links": VipOffer | null;
  "admin:vip-payments": VipPayment[];
  "community:links": CommunityLinks | null;
  "community:open-discord": { opened: boolean };
  "admin:discord-invite": CommunityLinks | null;
  "admin:social-link": CommunityLinks | null;
  "community:open-social": { opened: boolean };
  /** null when the backend isn't reachable or not updated yet (nothing is treated as paused). */
  "downtime:status": DowntimeStatus | null;
  "admin:set-downtime": DowntimeStatus;
  "admin:downtime-history": AdminLogEntry[];
}

/** Readable words for admin log actions (Records tab). Unknown actions are shown as-is. */
export const ADMIN_ACTION_LABEL: Record<string, string> = {
  create: "Created their login",
  approve: "Approved their request",
  deny: "Denied their request",
  remove: "Removed their access",
  remove_failed: "Tried to remove them (failed)",
  set_role: "Changed their role",
  reset_password: "Reset their password",
  strike_add: "Added a strike",
  strike_remove: "Removed a strike",
  set_vip: "Gave VIP",
  grant_vip: "Granted paid VIP",
  remove_vip: "Took VIP away",
  set_beta: "Marked as beta tester",
  remove_beta: "Unmarked beta tester",
  note: "Changed the private note",
  vip_paid: "Paid for VIP",
  vip_cancelled: "Cancelled VIP",
  rename: "Changed their display name",
  set_handle: "Changed their @",
  inventory_add: "Gave an item",
  inventory_remove: "Took an item away",
  inventory_add_bulk: "Gave items (in bulk)",
  bulk_give: "Gave items to many people",
  owner_recovery: "Owner account recovered (password reset from the owner's PC)",
  message: "Sent them a message",
  broadcast: "Sent a message to everyone",
  broadcast_end: "Ended a message to everyone",
  message_end: "Ended a message to them",
  rollout: "Changed an update rollout",
  rollout_person_add: "Sent them an update early",
  rollout_person_remove: "Took them off an early update",
  set_discord_invite: "Changed the Discord invite link",
  downtime_on: "Put in Downtime",
  downtime_off: "Brought back from Downtime",
  downtime_note: "Changed the Downtime note",
};
