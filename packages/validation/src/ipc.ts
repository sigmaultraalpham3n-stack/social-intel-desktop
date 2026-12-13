import { z } from "zod";
import { isSafeExternalUrl } from "./url";
import { PLATFORM_IDS, CONTENT_TYPES } from "@sid/shared";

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
]);
export type DataQuery = z.infer<typeof dataQuerySchema>;

export interface AuthStatus {
  configured: boolean;
  signedIn: boolean;
  email: string | null;
}

export type Row = Record<string, unknown>;
export type DataResult =
  | { view: "items" | "creators" | "topics" | "genres"; rows: Row[] }
  | { view: "status"; jobs: Row[]; counts: Row[]; budget: Row[] }
  | { view: "own"; accounts: Row[]; history: Row[]; content: Row[] };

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
} as const;

export type IpcChannel = keyof typeof ipcSchemas;
export type IpcRequest<C extends IpcChannel> = z.infer<(typeof ipcSchemas)[C]>;

export interface AppInfo {
  version: string;
  platform: string;
  electron: string;
}

export interface IpcResponses {
  "app:get-info": AppInfo;
  "shell:open-external": { opened: boolean };
  "auth:status": AuthStatus;
  "auth:sign-in": AuthStatus;
  "auth:sign-out": AuthStatus;
  "data:query": DataResult;
  "own:connect-tiktok": { opened: boolean };
}

export const IPC_CHANNELS = Object.keys(ipcSchemas) as IpcChannel[];

export function parseIpcRequest<C extends IpcChannel>(channel: C, payload: unknown): IpcRequest<C> {
  return ipcSchemas[channel].parse(payload) as IpcRequest<C>;
}
