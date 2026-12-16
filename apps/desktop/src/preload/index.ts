import { contextBridge, ipcRenderer, type IpcRendererEvent } from "electron";
import type { IpcResponses } from "@sid/validation";
import type { AppEvent, DesktopApi } from "./api";

const EVENTS: Record<AppEvent, string> = {
  navigate: "app:navigate",
  "alerts-changed": "app:alerts-changed",
  "settings-changed": "app:settings-changed",
  "fullscreen-changed": "app:fullscreen-changed",
};

// The only surface the renderer sees. No raw ipcRenderer, no Node APIs, no keys or tokens.
const api: DesktopApi = {
  getAppInfo: () => ipcRenderer.invoke("app:get-info") as Promise<IpcResponses["app:get-info"]>,
  openExternal: (url) => ipcRenderer.invoke("shell:open-external", { url }) as Promise<IpcResponses["shell:open-external"]>,
  auth: {
    status: () => ipcRenderer.invoke("auth:status") as Promise<IpcResponses["auth:status"]>,
    signIn: (email, password) => ipcRenderer.invoke("auth:sign-in", { email, password }) as Promise<IpcResponses["auth:sign-in"]>,
    signOut: () => ipcRenderer.invoke("auth:sign-out") as Promise<IpcResponses["auth:sign-out"]>,
    requestAccess: (req) => ipcRenderer.invoke("access:request", req.note ? req : { email: req.email, password: req.password, name: req.name }) as Promise<IpcResponses["access:request"]>,
  },
  own: {
    linkYoutube: (handle) => ipcRenderer.invoke("own:link-youtube", { handle }) as Promise<IpcResponses["own:link-youtube"]>,
    refresh: () => ipcRenderer.invoke("own:refresh") as Promise<IpcResponses["own:refresh"]>,
    disconnect: (accountId) => ipcRenderer.invoke("own:disconnect", { accountId }) as Promise<IpcResponses["own:disconnect"]>,
  },
  access: {
    list: () => ipcRenderer.invoke("access:list") as Promise<IpcResponses["access:list"]>,
    decide: (userId, approve, role) => ipcRenderer.invoke("access:decide", role ? { userId, approve, role } : { userId, approve }) as Promise<IpcResponses["access:decide"]>,
  },
  query: (q) => ipcRenderer.invoke("data:query", q) as Promise<IpcResponses["data:query"]>,
  connectTikTok: () => ipcRenderer.invoke("own:connect-tiktok") as Promise<IpcResponses["own:connect-tiktok"]>,
  connectYouTube: () => ipcRenderer.invoke("own:connect-youtube") as Promise<IpcResponses["own:connect-youtube"]>,
  saved: {
    set: (entityType, entityId, saved) => ipcRenderer.invoke("saved:set", { entityType, entityId, saved }) as Promise<IpcResponses["saved:set"]>,
    ids: () => ipcRenderer.invoke("saved:list-ids") as Promise<IpcResponses["saved:list-ids"]>,
  },
  alerts: {
    markRead: (ids) => ipcRenderer.invoke("alerts:mark-read", ids ? { ids } : {}) as Promise<IpcResponses["alerts:mark-read"]>,
    rules: () => ipcRenderer.invoke("alerts:rules") as Promise<IpcResponses["alerts:rules"]>,
    setRule: (kind, enabled) => ipcRenderer.invoke("alerts:set-rule", { kind, enabled }) as Promise<IpcResponses["alerts:set-rule"]>,
  },
  settings: {
    get: () => ipcRenderer.invoke("settings:get") as Promise<IpcResponses["settings:get"]>,
    set: (patch) => ipcRenderer.invoke("settings:set", patch) as Promise<IpcResponses["settings:set"]>,
  },
  monitoring: {
    get: () => ipcRenderer.invoke("monitoring:get") as Promise<IpcResponses["monitoring:get"]>,
    set: (enabled) => ipcRenderer.invoke("monitoring:set", { enabled }) as Promise<IpcResponses["monitoring:set"]>,
  },
  discover: {
    resetInfo: () => ipcRenderer.invoke("discover:reset-info") as Promise<IpcResponses["discover:reset-info"]>,
    reset: () => ipcRenderer.invoke("discover:reset", { confirm: "RESET" }) as Promise<IpcResponses["discover:reset"]>,
  },
  schedule: {
    get: () => ipcRenderer.invoke("schedule:get") as Promise<IpcResponses["schedule:get"]>,
    set: (job, everyMinutes) => ipcRenderer.invoke("schedule:set", { job, everyMinutes }) as Promise<IpcResponses["schedule:set"]>,
  },
  update: {
    check: () => ipcRenderer.invoke("update:check") as Promise<IpcResponses["update:check"]>,
    install: () => ipcRenderer.invoke("update:install") as Promise<IpcResponses["update:install"]>,
  },
  budget: {
    get: () => ipcRenderer.invoke("budget:get") as Promise<IpcResponses["budget:get"]>,
    set: (scope, capUsd) => ipcRenderer.invoke("budget:set", { scope, capUsd }) as Promise<IpcResponses["budget:set"]>,
  },
  tracked: {
    add: (platform, input) => ipcRenderer.invoke("tracked:add", { platform, input }) as Promise<IpcResponses["tracked:add"]>,
    remove: (id) => ipcRenderer.invoke("tracked:remove", { id }) as Promise<IpcResponses["tracked:remove"]>,
    refresh: (id) => ipcRenderer.invoke("tracked:refresh", id ? { id } : {}) as Promise<IpcResponses["tracked:refresh"]>,
  },
  window: {
    fullscreen: (on) => ipcRenderer.invoke("window:fullscreen", on === undefined ? {} : { on }) as Promise<IpcResponses["window:fullscreen"]>,
  },
  usage: () => ipcRenderer.invoke("usage:get") as Promise<IpcResponses["usage:get"]>,
  shortcuts: {
    status: () => ipcRenderer.invoke("shortcuts:status") as Promise<IpcResponses["shortcuts:status"]>,
    addDesktop: () => ipcRenderer.invoke("shortcuts:add-desktop") as Promise<IpcResponses["shortcuts:add-desktop"]>,
  },
  digestNow: () => ipcRenderer.invoke("digest:now") as Promise<IpcResponses["digest:now"]>,
  sendFeedback: (kind, message, name) => ipcRenderer.invoke("feedback:send", name ? { kind, message, name } : { kind, message }) as Promise<IpcResponses["feedback:send"]>,
  viewer: {
    list: () => ipcRenderer.invoke("viewer:list") as Promise<IpcResponses["viewer:list"]>,
    create: (email, password, name, role, flags) => ipcRenderer.invoke("viewer:create", {
      email, password, ...(name ? { name } : {}), ...(role ? { role } : {}), ...(flags?.beta ? { beta: true } : {}), ...(flags?.vip ? { vip: true } : {}),
    }) as Promise<IpcResponses["viewer:create"]>,
    setRole: (userId, role) => ipcRenderer.invoke("viewer:set-role", { userId, role }) as Promise<IpcResponses["viewer:set-role"]>,
    remove: (userId) => ipcRenderer.invoke("viewer:remove", { userId }) as Promise<IpcResponses["viewer:remove"]>,
    setPassword: (userId, password) => ipcRenderer.invoke("viewer:set-password", { userId, password }) as Promise<IpcResponses["viewer:set-password"]>,
    details: (userId) => ipcRenderer.invoke("viewer:details", { userId }) as Promise<IpcResponses["viewer:details"]>,
  },
  admin: {
    records: () => ipcRenderer.invoke("admin:records") as Promise<IpcResponses["admin:records"]>,
    log: (userId, limit) => ipcRenderer.invoke("admin:log", { ...(userId ? { userId } : {}), ...(limit ? { limit } : {}) }) as Promise<IpcResponses["admin:log"]>,
    setFlags: (userId, flags) => ipcRenderer.invoke("admin:set-flags", {
      userId, ...(flags.vip !== undefined ? { vip: flags.vip } : {}), ...(flags.beta !== undefined ? { beta: flags.beta } : {}),
    }) as Promise<IpcResponses["admin:set-flags"]>,
    strike: (userId, delta, reason) => ipcRenderer.invoke("admin:strike", { userId, delta, ...(reason ? { reason } : {}) }) as Promise<IpcResponses["admin:strike"]>,
    setNote: (userId, note) => ipcRenderer.invoke("admin:set-note", { userId, note }) as Promise<IpcResponses["admin:set-note"]>,
    messages: () => ipcRenderer.invoke("admin:messages") as Promise<IpcResponses["admin:messages"]>,
    sendMessage: (userId, title, body) => ipcRenderer.invoke("admin:send-message", { userId, title, body }) as Promise<IpcResponses["admin:send-message"]>,
    endMessage: (id) => ipcRenderer.invoke("admin:end-message", { id }) as Promise<IpcResponses["admin:end-message"]>,
    rename: (userId, name, message) => ipcRenderer.invoke("admin:rename", { userId, name, message }) as Promise<IpcResponses["admin:rename"]>,
    setHandle: (userId, handle, message) => ipcRenderer.invoke("admin:set-handle", { userId, handle, message }) as Promise<IpcResponses["admin:set-handle"]>,
    inventory: (userId) => ipcRenderer.invoke("admin:inventory", { userId }) as Promise<IpcResponses["admin:inventory"]>,
    giveItem: (userId, itemId) => ipcRenderer.invoke("admin:give-item", { userId, itemId }) as Promise<IpcResponses["admin:give-item"]>,
    takeItem: (userId, itemId) => ipcRenderer.invoke("admin:take-item", { userId, itemId }) as Promise<IpcResponses["admin:take-item"]>,
    bulkGive: (userIds, itemIds) => ipcRenderer.invoke("admin:bulk-give", { userIds, itemIds }) as Promise<IpcResponses["admin:bulk-give"]>,
    setVipLinks: (paymentLink, manageLink) => ipcRenderer.invoke("admin:vip-links", { paymentLink, manageLink }) as Promise<IpcResponses["admin:vip-links"]>,
    vipPayments: (userId) => ipcRenderer.invoke("admin:vip-payments", userId ? { userId } : {}) as Promise<IpcResponses["admin:vip-payments"]>,
    setSocialLink: (platform, link) => ipcRenderer.invoke("admin:social-link", { platform, link }) as Promise<IpcResponses["admin:social-link"]>,
    setDiscordInvite: (link) => ipcRenderer.invoke("admin:discord-invite", { link }) as Promise<IpcResponses["admin:discord-invite"]>,
  },
  downtime: {
    status: () => ipcRenderer.invoke("downtime:status") as Promise<IpcResponses["downtime:status"]>,
    set: (feature, on, note, label) => ipcRenderer.invoke("admin:set-downtime", { feature, on, ...(note !== undefined ? { note } : {}), ...(label ? { label } : {}) }) as Promise<IpcResponses["admin:set-downtime"]>,
    history: () => ipcRenderer.invoke("admin:downtime-history") as Promise<IpcResponses["admin:downtime-history"]>,
  },
  community: {
    links: () => ipcRenderer.invoke("community:links") as Promise<IpcResponses["community:links"]>,
    openDiscord: () => ipcRenderer.invoke("community:open-discord") as Promise<IpcResponses["community:open-discord"]>,
    openSocial: (platform) => ipcRenderer.invoke("community:open-social", { platform }) as Promise<IpcResponses["community:open-social"]>,
  },
  vip: {
    offer: () => ipcRenderer.invoke("vip:offer") as Promise<IpcResponses["vip:offer"]>,
    checkout: () => ipcRenderer.invoke("vip:checkout") as Promise<IpcResponses["vip:checkout"]>,
    manage: () => ipcRenderer.invoke("vip:manage") as Promise<IpcResponses["vip:manage"]>,
  },
  messages: {
    mine: () => ipcRenderer.invoke("me:messages") as Promise<IpcResponses["me:messages"]>,
    dismiss: (id) => ipcRenderer.invoke("me:dismiss-message", { id }) as Promise<IpcResponses["me:dismiss-message"]>,
  },
  rollout: {
    get: () => ipcRenderer.invoke("rollout:get") as Promise<IpcResponses["rollout:get"]>,
    set: (version, s) => ipcRenderer.invoke("rollout:set", {
      version, betaAt: s.betaAt, everyoneAt: s.everyoneAt, paused: s.paused, ...(s.note !== undefined ? { note: s.note } : {}),
    }) as Promise<IpcResponses["rollout:set"]>,
    person: (version, userId, add) => ipcRenderer.invoke("rollout:person", { version, userId, add }) as Promise<IpcResponses["rollout:person"]>,
    sync: () => ipcRenderer.invoke("rollout:sync") as Promise<IpcResponses["rollout:sync"]>,
  },
  myStatus: () => ipcRenderer.invoke("me:status") as Promise<IpcResponses["me:status"]>,
  usageSync: (pages) => ipcRenderer.invoke("usage:sync", { pages }) as Promise<IpcResponses["usage:sync"]>,
  lifetime: () => ipcRenderer.invoke("lifetime:get") as Promise<IpcResponses["lifetime:get"]>,
  profile: {
    get: () => ipcRenderer.invoke("profile:get") as Promise<IpcResponses["profile:get"]>,
    act: (req) => ipcRenderer.invoke("profile:act", req) as Promise<IpcResponses["profile:act"]>,
  },
  on: (event, cb) => {
    const channel = EVENTS[event];
    const listener = (_e: IpcRendererEvent, arg?: unknown) => cb(typeof arg === "string" ? arg : undefined);
    ipcRenderer.on(channel, listener);
    return () => { ipcRenderer.removeListener(channel, listener); };
  },
};

contextBridge.exposeInMainWorld("desktop", api);
