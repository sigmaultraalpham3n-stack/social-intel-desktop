export interface DesktopApi {
  getAppInfo(): Promise<{ version: string; platform: string; electron: string }>;
  openExternal(url: string): Promise<{ opened: boolean }>;
}
