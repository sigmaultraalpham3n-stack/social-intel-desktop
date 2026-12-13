import type { AlertKind, AuthStatus, DataQuery, DataResult, LocalSettings, SavedEntityType } from "@sid/validation";

export type AppEvent = "navigate" | "alerts-changed" | "settings-changed";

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
  saved: {
    set(entityType: SavedEntityType, entityId: string, saved: boolean): Promise<{ saved: boolean }>;
    ids(): Promise<string[]>;
  };
  alerts: {
    markRead(ids?: number[]): Promise<{ updated: number }>;
    rules(): Promise<Record<AlertKind, boolean>>;
    setRule(kind: AlertKind, enabled: boolean): Promise<Record<AlertKind, boolean>>;
  };
  settings: {
    get(): Promise<LocalSettings>;
    set(patch: Partial<LocalSettings>): Promise<LocalSettings>;
  };
  monitoring: {
    get(): Promise<{ enabled: boolean }>;
    set(enabled: boolean): Promise<{ enabled: boolean }>;
  };
  /** Subscribes to a main-process event; returns an unsubscribe function. "navigate" passes a section id. */
  on(event: AppEvent, cb: (arg?: string) => void): () => void;
}
