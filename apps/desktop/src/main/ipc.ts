import { app, ipcMain, shell } from "electron";
import { IPC_CHANNELS, parseIpcRequest, type IpcChannel, type IpcResponses } from "@sid/validation";
import type { Logger } from "@sid/shared";
import {
  alertRules, authStatus, budgetCaps, connectTikTok, markAlertsRead, monitoring, runQuery, savedIds, schedules, setAlertRule, setBudgetCap, setMonitoring, setSaved, setSchedule, signIn, signOut, viewer, manageViewer, addTracked, removeTracked, refreshTracked, sendFeedback,
} from "./backend";
import { checkAlertsNow, getSettings, showDigestNow, updateSettings } from "./background";
import { usageInfo } from "./usage";
import { setFullscreen } from "./window-mode";
import { checkForUpdate, installUpdate } from "./updater";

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
  "auth:sign-in": async ({ email, password }) => {
    const s = await signIn(email, password, log);
    checkAlertsNow();
    return s;
  },
  "auth:sign-out": async () => signOut(),
  "data:query": async (q) => runQuery(q),
  "own:connect-tiktok": async () => connectTikTok(),
  "saved:set": async ({ entityType, entityId, saved }) => setSaved(entityType, entityId, saved),
  "saved:list-ids": async () => savedIds(),
  "alerts:mark-read": async ({ ids }) => markAlertsRead(ids),
  "alerts:rules": async () => alertRules(),
  "alerts:set-rule": async ({ kind, enabled }) => setAlertRule(kind, enabled),
  "settings:get": async () => getSettings(),
  "settings:set": async (patch) => updateSettings(patch),
  "monitoring:get": async () => monitoring(),
  "monitoring:set": async ({ enabled }) => {
    const r = await setMonitoring(enabled);
    checkAlertsNow();
    return r;
  },
  "schedule:get": async () => schedules(),
  "schedule:set": async ({ job, everyMinutes }) => setSchedule(job, everyMinutes),
  "update:check": async () => checkForUpdate(),
  "update:install": async () => installUpdate(),
  "viewer:get": async () => viewer(),
  "viewer:create": async ({ email, password }) => manageViewer({ action: "create", email, password }),
  "viewer:remove": async () => manageViewer({ action: "remove" }),
  "tracked:add": async ({ platform, input }) => addTracked(platform, input),
  "tracked:remove": async ({ id }) => removeTracked(id),
  "tracked:refresh": async ({ id }) => refreshTracked(id),
  "window:fullscreen": async ({ on }) => setFullscreen(on),
  "usage:get": async () => usageInfo(),
  "digest:now": async () => ({ shown: await showDigestNow() }),
  "feedback:send": async ({ kind, message, name }) => sendFeedback(kind, message, name, app.getVersion()),
  "budget:get": async () => budgetCaps(),
  "budget:set": async ({ scope, capUsd }) => setBudgetCap(scope, capUsd),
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
        // Viewer management and tracked-account errors are written for people (no secrets), so pass them through.
        if ((channel.startsWith("viewer:") || channel.startsWith("tracked:") || channel === "feedback:send") && err instanceof Error) throw new Error(err.message, { cause: err });
        throw new Error(`Request failed: ${channel}`, { cause: err });
      }
    });
  }
}
