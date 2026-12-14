import type { TrackablePlatform } from "@sid/shared";
import type { FeedbackKind, FeedbackResult, UsageInfo, TrackedAddResult, AlertKind, AuthStatus, BudgetCap, DataQuery, DataResult, JobSchedule, LocalSettings, SavedEntityType, ScheduledJob, UpdateInfo, ViewerInfo } from "@sid/validation";

export type AppEvent = "navigate" | "alerts-changed" | "settings-changed" | "fullscreen-changed";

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
  schedule: {
    get(): Promise<JobSchedule[]>;
    set(job: ScheduledJob, everyMinutes: number): Promise<JobSchedule[]>;
  };
  update: {
    check(): Promise<UpdateInfo>;
    install(): Promise<{ started: boolean }>;
  };
  budget: {
    get(): Promise<BudgetCap[]>;
    set(scope: string, capUsd: number): Promise<BudgetCap[]>;
  };
  tracked: {
    add(platform: TrackablePlatform, input: string): Promise<TrackedAddResult>;
    remove(id: string): Promise<{ removed: boolean }>;
    refresh(id?: string): Promise<{ started: boolean }>;
  };
  window: {
    /** Turns true full screen on or off (toggles when `on` is left out). */
    fullscreen(on?: boolean): Promise<{ on: boolean }>;
  };
  usage(): Promise<UsageInfo>;
  digestNow(): Promise<{ shown: boolean }>;
  sendFeedback(kind: FeedbackKind, message: string, name?: string): Promise<FeedbackResult>;
  viewer: {
    get(): Promise<ViewerInfo | null>;
    create(email: string, password: string): Promise<ViewerInfo | null>;
    remove(): Promise<ViewerInfo | null>;
  };
  /** Subscribes to a main-process event; returns an unsubscribe function. "navigate" passes a section id; "fullscreen-changed" passes "1" or "0". */
  on(event: AppEvent, cb: (arg?: string) => void): () => void;
}
