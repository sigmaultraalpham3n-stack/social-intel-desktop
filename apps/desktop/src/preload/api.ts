import type { SocialPlatform, TrackablePlatform } from "@sid/shared";
import type { FeedbackKind, FeedbackResult, UsageInfo, TrackedAddResult, AlertKind, AuthStatus, BudgetCap, DataQuery, DataResult, JobSchedule, LocalSettings, SavedEntityType, ScheduledJob, UpdateInfo, ViewerSummary, ViewerDetails, CloudLifetime, AccessRequest, PersonRole, DiscoverResetInfo, DiscoverResetResult, MyProfile, ProfileActResult, IpcRequest, Records, AdminLogEntry, MyStatus, SentMessage, InboxMessage, AdminInventory, VipOffer, VipPayment, RolloutOverview, CommunityLinks, BulkGiveResult, DowntimeStatus, ShortcutStatus } from "@sid/validation";

export type AppEvent = "navigate" | "alerts-changed" | "settings-changed" | "fullscreen-changed";

export interface DesktopApi {
  getAppInfo(): Promise<{ version: string; platform: string; electron: string }>;
  openExternal(url: string): Promise<{ opened: boolean }>;
  auth: {
    status(): Promise<AuthStatus>;
    signIn(email: string, password: string): Promise<AuthStatus>;
    signOut(): Promise<AuthStatus>;
    /** Asks the owner for access (works without signing in). */
    requestAccess(req: { email: string; password: string; name: string; note?: string }): Promise<{ requested: boolean }>;
  };
  own: {
    linkYoutube(handle: string | null): Promise<{ handle: string | null }>;
    refresh(): Promise<{ status: string }>;
    disconnect(accountId: string): Promise<{ removed: boolean }>;
  };
  access: {
    list(): Promise<AccessRequest[]>;
    decide(userId: string, approve: boolean, role?: PersonRole): Promise<AccessRequest[]>;
  };
  query(q: DataQuery): Promise<DataResult>;
  connectTikTok(): Promise<{ opened: boolean }>;
  /** Opens Google's read-only sign-in for YouTube Analytics (watch time, retention, per-video analytics). */
  connectYouTube(): Promise<{ opened: boolean }>;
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
  discover: {
    resetInfo(): Promise<DiscoverResetInfo | null>;
    reset(): Promise<DiscoverResetResult>;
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
  shortcuts: {
    /** Whether Trendscope is on the desktop, in the Start menu and pinned to the taskbar (null = couldn't tell). */
    status(): Promise<ShortcutStatus>;
    /** Puts the Trendscope icon on the desktop (or repairs it). */
    addDesktop(): Promise<ShortcutStatus>;
  };
  digestNow(): Promise<{ shown: boolean }>;
  sendFeedback(kind: FeedbackKind, message: string, name?: string): Promise<FeedbackResult>;
  viewer: {
    list(): Promise<ViewerSummary[]>;
    create(email: string, password: string, name?: string, role?: PersonRole, flags?: { beta?: boolean; vip?: boolean }): Promise<ViewerSummary[]>;
    setRole(userId: string, role: PersonRole): Promise<ViewerSummary[]>;
    remove(userId: string): Promise<ViewerSummary[]>;
    setPassword(userId: string, password: string): Promise<{ changed: boolean }>;
    details(userId: string): Promise<ViewerDetails | null>;
  };
  /** Owner and co-owners only (the database refuses everyone else): Records tab, strikes, VIP, beta, notes. */
  admin: {
    records(): Promise<Records>;
    log(userId?: string, limit?: number): Promise<AdminLogEntry[]>;
    setFlags(userId: string, flags: { vip?: boolean; beta?: boolean }): Promise<Records>;
    strike(userId: string, delta: number, reason?: string): Promise<{ strikes: number }>;
    setNote(userId: string, note: string): Promise<{ saved: boolean }>;
    /** Messages sent by admins, newest first, with how many have seen them. */
    messages(): Promise<SentMessage[]>;
    /** userId null = everyone (shown on every Overview until ended). */
    sendMessage(userId: string | null, title: string, body: string): Promise<SentMessage[]>;
    endMessage(id: number): Promise<SentMessage[]>;
    /** Changes someone's username (no 14-day limit) and sends them `message` saying why. */
    rename(userId: string, name: string, message: string): Promise<{ username: string }>;
    setHandle(userId: string, handle: string, message: string): Promise<{ handle: string }>;
    inventory(userId: string): Promise<AdminInventory>;
    giveItem(userId: string, itemId: string): Promise<AdminInventory>;
    takeItem(userId: string, itemId: string): Promise<AdminInventory>;
    /** Gives every item to every person (up to 500 people); the owner and co-owners are skipped (they have everything). */
    bulkGive(userIds: string[], itemIds: string[]): Promise<BulkGiveResult>;
    /** Owner only: the payment page and the manage-subscription page ("" clears). */
    setVipLinks(paymentLink: string, manageLink: string): Promise<VipOffer | null>;
    vipPayments(userId?: string): Promise<VipPayment[]>;
    /** Owner only: the Discord invite shown on the Overview card and the Feedback note ("" clears and hides both). */
    setDiscordInvite(link: string): Promise<CommunityLinks | null>;
    /** Owner only: set or clear ("") one platform's link. */
    setSocialLink(platform: SocialPlatform, link: string): Promise<CommunityLinks | null>;
  };
  /** Downtime: what's paused (anyone, even signed out) and, for the owner and co-owners, pausing and the history. */
  downtime: {
    /** null when offline or before the backend update: nothing counts as paused. */
    status(): Promise<DowntimeStatus | null>;
    /** Owner and co-owners: on = pause (calling again changes the note), off = bring back. */
    set(feature: string, on: boolean, note?: string, label?: string): Promise<DowntimeStatus>;
    history(): Promise<AdminLogEntry[]>;
  };
  community: {
    /** null before the backend update; discordInvite null = no Discord card or note. */
    links(): Promise<CommunityLinks | null>;
    /** Opens the Discord invite in the browser (or the Discord app). */
    openDiscord(): Promise<{ opened: boolean }>;
    /** Opens the owner-set TikTok / YouTube / Instagram page (or Discord). Works signed out. */
    openSocial(platform: SocialPlatform): Promise<{ opened: boolean }>;
  };
  vip: {
    /** null before the backend update; paymentLink null = no Buy button yet. */
    offer(): Promise<VipOffer | null>;
    /** Opens the payment page in the browser with this login attached. */
    checkout(): Promise<{ opened: boolean }>;
    manage(): Promise<{ opened: boolean }>;
  };
  /** Messages to the signed-in person for the Overview. */
  messages: {
    mine(): Promise<InboxMessage[]>;
    dismiss(id: number): Promise<InboxMessage[]>;
  };
  /** Owner and co-owners only: who gets each new version and when (update rollout). Times are ISO strings or null. */
  rollout: {
    get(): Promise<RolloutOverview>;
    set(version: string, s: { betaAt: string | null; everyoneAt: string | null; paused: boolean; note?: string | null }): Promise<RolloutOverview>;
    person(version: string, userId: string, add: boolean): Promise<RolloutOverview>;
    sync(): Promise<{ configured: boolean; message: string | null; overview: RolloutOverview }>;
  };
  /** The signed-in person's VIP / beta state; null before the backend update. */
  myStatus(): Promise<MyStatus | null>;
  /** Sends this login's usage counters (and the time per page) to the cloud so they count toward Lifetime and the owner can see viewers' use. */
  usageSync(pages: Record<string, number>): Promise<{ synced: boolean }>;
  /** This login's lifetime numbers kept in the cloud; null before the backend update or when offline. */
  lifetime(): Promise<CloudLifetime | null>;
  /** Your profile (username, picture, banner, theme), inventory and banner drop; null before the backend update. */
  profile: {
    get(): Promise<MyProfile | null>;
    act(req: IpcRequest<"profile:act">): Promise<ProfileActResult>;
  };
  /** Subscribes to a main-process event; returns an unsubscribe function. "navigate" passes a section id; "fullscreen-changed" passes "1" or "0". */
  on(event: AppEvent, cb: (arg?: string) => void): () => void;
}
