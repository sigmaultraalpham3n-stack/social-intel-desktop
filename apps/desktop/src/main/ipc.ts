import { app, ipcMain, shell } from "electron";
import { IPC_CHANNELS, parseIpcRequest, type IpcChannel, type IpcResponses } from "@sid/validation";
import type { Logger } from "@sid/shared";
import {
  alertRules, authStatus, budgetCaps, connectTikTok, connectYouTube, markAlertsRead, monitoring, runQuery, savedIds, schedules, setAlertRule, setBudgetCap, setMonitoring, resetDiscover, discoverResetInfo, setSaved, setSchedule, signIn, signOut, viewers, viewerDetails, manageViewer, myLifetime, accessRequests, requestAccess, linkYoutube, refreshOwn, disconnectOwn, addTracked, removeTracked, refreshTracked, sendFeedback, myProfile, profileAct,
} from "./backend";
import { adminHandlers } from "./admin";
import { clearDowntimeCache, guardDowntime } from "./downtime";
import { myUpdateCheck, rolloutHandlers } from "./rollout";
import { checkAlertsNow, getSettings, showDigestNow, updateSettings } from "./background";
import { syncUsage, usageInfo } from "./usage";
import { setFullscreen } from "./window-mode";
import { addDesktopShortcut, shortcutStatus } from "./shortcuts";
import { checkForUpdate, installUpdate, setRolloutSource } from "./updater";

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
    clearDowntimeCache();
    checkAlertsNow();
    return s;
  },
  "auth:sign-out": async () => { clearDowntimeCache(); return signOut(); },
  "data:query": async (q) => runQuery(q),
  "own:connect-tiktok": async () => connectTikTok(),
  "own:connect-youtube": async () => connectYouTube(),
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
  "discover:reset-info": async () => discoverResetInfo(),
  "discover:reset": async () => resetDiscover(),
  "schedule:get": async () => schedules(),
  "schedule:set": async ({ job, everyMinutes }) => setSchedule(job, everyMinutes),
  "update:check": async () => checkForUpdate(),
  "update:install": async () => installUpdate(),
  "viewer:list": async () => viewers(),
  "viewer:create": async ({ email, password, name, role, beta, vip }) => { await manageViewer({ action: "create", email, password, name, role, beta, vip }); return viewers(); },
  "viewer:set-role": async ({ userId, role }) => { await manageViewer({ action: "set-role", userId, role }); return viewers(); },
  "access:request": async (req) => requestAccess(req),
  "access:list": async () => accessRequests(),
  "access:decide": async ({ userId, approve, role }) => {
    await manageViewer(approve ? { action: "approve", userId, role } : { action: "deny", userId });
    return accessRequests();
  },
  "own:link-youtube": async ({ handle }) => linkYoutube(handle),
  "own:refresh": async () => refreshOwn(),
  "own:disconnect": async ({ accountId }) => disconnectOwn(accountId),
  "viewer:remove": async ({ userId }) => { await manageViewer({ action: "remove", userId }); return viewers(); },
  "viewer:set-password": async ({ userId, password }) => { await manageViewer({ action: "set-password", userId, password }); return { changed: true }; },
  "viewer:details": async ({ userId }) => viewerDetails(userId),
  "usage:sync": async ({ pages }) => ({ synced: await syncUsage(pages) }),
  "lifetime:get": async () => myLifetime(),
  "profile:get": async () => myProfile(),
  "profile:act": async (req) => profileAct(req),
  "tracked:add": async ({ platform, input }) => addTracked(platform, input),
  "tracked:remove": async ({ id }) => removeTracked(id),
  "tracked:refresh": async ({ id }) => refreshTracked(id),
  "window:fullscreen": async ({ on }) => setFullscreen(on),
  "usage:get": async () => usageInfo(),
  "shortcuts:status": async () => shortcutStatus(),
  "shortcuts:add-desktop": async () => addDesktopShortcut(),
  "digest:now": async () => ({ shown: await showDigestNow() }),
  "feedback:send": async ({ kind, message, name }) => sendFeedback(kind, message, name, app.getVersion()),
  "budget:get": async () => budgetCaps(),
  "budget:set": async ({ scope, capUsd }) => setBudgetCap(scope, capUsd),
  ...adminHandlers,
  ...rolloutHandlers,
};

/** Registers only allow-listed channels; every payload is schema-validated before use. */
export function registerIpc(logger: Logger): void {
  log = logger;
  setRolloutSource(myUpdateCheck);
  for (const channel of IPC_CHANNELS) {
    ipcMain.handle(channel, async (event, payload: unknown) => {
      if (!event.senderFrame?.url.startsWith(process.env["ELECTRON_RENDERER_URL"] ?? "file://")) {
        log.warn("IPC from unexpected origin rejected", { channel, origin: event.senderFrame?.url });
        throw new Error("Forbidden");
      }
      try {
        const parsed = parseIpcRequest(channel, payload);
        // Downtime: a paused feature's actions are refused here, whatever page they come from.
        await guardDowntime(channel, parsed);
        return await (handlers[channel] as Handler<typeof channel>)(parsed as never);
      } catch (err) {
        log.warn("IPC request failed", { channel, error: String(err) });
        // People management, access requests, Performance and tracked-account errors are written for people (no secrets), so pass them through.
        if (err instanceof Error && / is being fixed right now /.test(err.message)) throw new Error(err.message, { cause: err });
        if ((channel.startsWith("viewer:") || channel.startsWith("admin:") || channel.startsWith("vip:") || channel.startsWith("community:") || channel.startsWith("rollout:") || channel === "me:dismiss-message" || channel.startsWith("tracked:") || channel.startsWith("access:") || channel.startsWith("own:") || channel === "update:install" || channel === "feedback:send") && err instanceof Error) throw new Error(err.message, { cause: err });
        throw new Error(`Request failed: ${channel}`, { cause: err });
      }
    });
  }
}
