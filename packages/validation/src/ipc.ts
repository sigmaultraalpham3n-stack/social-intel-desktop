import { z } from "zod";
import { isSafeExternalUrl } from "./url";

/**
 * Every IPC channel the renderer may call, with its request schema.
 * The main process rejects any channel not listed here and any payload that fails validation.
 */
export const ipcSchemas = {
  "app:get-info": z.undefined(),
  "shell:open-external": z.object({
    url: z.string().refine(isSafeExternalUrl, { message: "Only http(s) URLs are allowed" }),
  }),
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
}

export const IPC_CHANNELS = Object.keys(ipcSchemas) as IpcChannel[];

export function parseIpcRequest<C extends IpcChannel>(channel: C, payload: unknown): IpcRequest<C> {
  return ipcSchemas[channel].parse(payload) as IpcRequest<C>;
}
