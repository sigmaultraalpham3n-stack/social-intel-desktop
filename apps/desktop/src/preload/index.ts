import { contextBridge, ipcRenderer } from "electron";
import type { IpcResponses } from "@sid/validation";
import type { DesktopApi } from "./api";

// The only surface the renderer sees. No raw ipcRenderer, no Node APIs, no keys or tokens.
const api: DesktopApi = {
  getAppInfo: () => ipcRenderer.invoke("app:get-info") as Promise<IpcResponses["app:get-info"]>,
  openExternal: (url) => ipcRenderer.invoke("shell:open-external", { url }) as Promise<IpcResponses["shell:open-external"]>,
  auth: {
    status: () => ipcRenderer.invoke("auth:status") as Promise<IpcResponses["auth:status"]>,
    signIn: (email, password) => ipcRenderer.invoke("auth:sign-in", { email, password }) as Promise<IpcResponses["auth:sign-in"]>,
    signOut: () => ipcRenderer.invoke("auth:sign-out") as Promise<IpcResponses["auth:sign-out"]>,
  },
  query: (q) => ipcRenderer.invoke("data:query", q) as Promise<IpcResponses["data:query"]>,
  connectTikTok: () => ipcRenderer.invoke("own:connect-tiktok") as Promise<IpcResponses["own:connect-tiktok"]>,
};

contextBridge.exposeInMainWorld("desktop", api);
