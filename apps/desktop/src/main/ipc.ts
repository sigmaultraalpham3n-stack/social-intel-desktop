import { app, ipcMain, shell } from "electron";
import { IPC_CHANNELS, parseIpcRequest, type IpcChannel, type IpcResponses } from "@sid/validation";
import type { Logger } from "@sid/shared";
import { authStatus, connectTikTok, runQuery, signIn, signOut } from "./backend";

type Handler<C extends IpcChannel> = (payload: ReturnType<typeof parseIpcRequest<C>>) => Promise<IpcResponses[C]>;

let log: Logger;

const handlers: { [C in IpcChannel]: Handler<C> } = {
  "app:get-info": async () => ({
    version: app.getVersion(),
    platform: process.platform,
    electron: process.versions.electron,
  }),
  "shell:open-external": async ({ url }) => {
    await shell.openExternal(url);
    return { opened: true };
  },
  "auth:status": async () => authStatus(),
  "auth:sign-in": async ({ email, password }) => signIn(email, password, log),
  "auth:sign-out": async () => signOut(),
  "data:query": async (q) => runQuery(q),
  "own:connect-tiktok": async () => connectTikTok(),
};

/** Registers only allow-listed channels; every payload is schema-validated before use. */
export function registerIpc(logger: Logger): void {
  log = logger;
  for (const channel of IPC_CHANNELS) {
    ipcMain.handle(channel, async (event, payload: unknown) => {
      if (!event.senderFrame?.url.startsWith(process.env["ELECTRON_RENDERER_URL"] ?? "file://")) {
        log.warn("IPC from unexpected origin rejected", { channel, origin: event.senderFrame?.url });
        throw new Error("Forbidden");
      }
      try {
        const parsed = parseIpcRequest(channel, payload);
        return await (handlers[channel] as Handler<typeof channel>)(parsed as never);
      } catch (err) {
        log.warn("IPC request failed", { channel, error: String(err) });
        throw new Error(`Request failed: ${channel}`, { cause: err });
      }
    });
  }
}
