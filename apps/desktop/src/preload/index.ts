import { contextBridge, ipcRenderer } from "electron";
import type { IpcResponses } from "@sid/validation";
import type { DesktopApi } from "./api";

// The only surface the renderer sees. No raw ipcRenderer, no Node APIs.
const api: DesktopApi = {
  getAppInfo: () => ipcRenderer.invoke("app:get-info") as Promise<IpcResponses["app:get-info"]>,
  openExternal: (url: string) =>
    ipcRenderer.invoke("shell:open-external", { url }) as Promise<IpcResponses["shell:open-external"]>,
};

contextBridge.exposeInMainWorld("desktop", api);
