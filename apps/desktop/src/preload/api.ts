import type { AuthStatus, DataQuery, DataResult } from "@sid/validation";

export interface DesktopApi {
  getAppInfo(): Promise<{ version: string; platform: string; electron: string }>;
  openExternal(url: string): Promise<{ opened: boolean }>;
  auth: {
    status(): Promise<AuthStatus>;
    signIn(email: string, password: string): Promise<AuthStatus>;
    signOut(): Promise<AuthStatus>;
  };
  query(q: DataQuery): Promise<DataResult>;
  connectTikTok(): Promise<{ opened: boolean }>;
}
