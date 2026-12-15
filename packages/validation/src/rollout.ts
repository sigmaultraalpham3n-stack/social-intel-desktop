import { z } from "zod";

/**
 * Update rollout (migration 000060): owner and co-owners choose when each new version reaches beta testers,
 * hand-picked people and everyone. Merged into ipcSchemas / IpcResponses in ipc.ts; the database checks every call.
 */

/** Where a version stands for the people it has reached so far. */
export type RolloutStage = "held" | "people" | "beta" | "everyone" | "paused";

/** One version on the download page (or in the rollout table), newest first. */
export interface RolloutRelease {
  version: string;
  publishedAt: string | null;
  /** On the download page as a normal release (true), as a pre-release (false), or not there (null). */
  onPage: boolean | null;
  /** Set by the owner / a co-owner; null = no rollout row (a release made before rollout controls or with "Everyone now"). */
  betaAt: string | null;
  everyoneAt: string | null;
  paused: boolean;
  note: string | null;
  /** Hand-picked people (user ids). */
  people: string[];
  stage: RolloutStage;
  /** Whether rollout settings exist for this version. */
  managed: boolean;
  githubPublic: boolean | null;
  githubSyncedAt: string | null;
  githubError: string | null;
  updatedBy: string | null;
  updatedAt: string | null;
  /** How many people's apps last reported this version. */
  running: number;
}
export interface RolloutPerson {
  userId: string;
  email: string;
  name: string | null;
  role: "owner" | "co_owner" | "member";
  isBeta: boolean;
  /** The version their app last reported, and when; null before they open a copy with rollout controls. */
  version: string | null;
  seenAt: string | null;
}
export interface RolloutOverview {
  releases: RolloutRelease[];
  people: RolloutPerson[];
  betaTesters: number;
  /** Why the download page list is missing (offline / GitHub limit), else null. */
  pageError: string | null;
}

const version = z.string().regex(/^\d{1,4}\.\d{1,4}\.\d{1,4}$/);
const when = z.string().datetime({ offset: true }).nullable();

export const rolloutIpcSchemas = {
  "rollout:get": z.undefined(),
  "rollout:set": z.object({ version, betaAt: when, everyoneAt: when, paused: z.boolean(), note: z.string().max(300).nullable().optional() }).strict(),
  "rollout:person": z.object({ version, userId: z.string().uuid(), add: z.boolean() }).strict(),
  "rollout:sync": z.undefined(),
} as const;

export interface RolloutIpcResponses {
  "rollout:get": RolloutOverview;
  "rollout:set": RolloutOverview;
  "rollout:person": RolloutOverview;
  "rollout:sync": { configured: boolean; message: string | null; overview: RolloutOverview };
}

/** The stage a version is in at `now`, from its rollout settings. */
export function rolloutStage(r: { betaAt: string | null; everyoneAt: string | null; paused: boolean; people: string[]; managed: boolean; onPage: boolean | null }, now = Date.now()): RolloutStage {
  if (!r.managed) return r.onPage === false ? "held" : "everyone";
  if (r.paused) return "paused";
  const past = (t: string | null) => t !== null && Date.parse(t) <= now;
  if (past(r.everyoneAt)) return "everyone";
  if (past(r.betaAt)) return "beta";
  if (r.people.length) return "people";
  return "held";
}
