import { lazy, Suspense, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import type { AuthStatus } from "@sid/validation";
import { SECTIONS } from "./sections";
import { Sidebar } from "./components/Sidebar";
import { Icon } from "./components/Icons";
import { useTheme } from "./lib/theme";
import { Login } from "./views/Login";
import { Overview } from "./views/Overview";
import { MessagesBoard } from "./components/Messages";
import { SavedProvider } from "./lib/saved";
import { UpdateBanner } from "./components/UpdateBanner";
import { LevelChip } from "./components/LevelChip";
import { ProfileProvider } from "./lib/profile";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { RoleContext } from "./lib/role";
import { CheatSheet, WhatsNew } from "./components/Overlays";
import { clearDataCache, pageLoadsInFlight, prefetch } from "./lib/useData";
import { installClickSounds, play } from "./lib/sound";
import { enterTab, tabSeconds } from "./lib/tabtime";
import { markWhatsNewSeen, pendingWhatsNew } from "./lib/whatsnew";
import { useFullscreen } from "./lib/fullscreen";
import { DowntimeProvider, Paused, useDowntime } from "./lib/downtime";
import { HomeScreen } from "./components/HomeScreen";

// Overview is in the main bundle (first page most of the time); every other page loads on first visit.
const ItemsViews = () => import("./views/ItemsView");
const OtherViews = () => import("./views/OtherViews");
const PersonalViews = () => import("./views/PersonalViews");
const TrendingNowView = lazy(() => ItemsViews().then((m) => ({ default: m.TrendingNowView })));
const EmergingView = lazy(() => ItemsViews().then((m) => ({ default: m.EmergingView })));
const VideosView = lazy(() => ItemsViews().then((m) => ({ default: m.VideosView })));
const SearchView = lazy(() => ItemsViews().then((m) => ({ default: m.SearchView })));
const TopicsView = lazy(() => OtherViews().then((m) => ({ default: m.TopicsView })));
const CreatorsView = lazy(() => OtherViews().then((m) => ({ default: m.CreatorsView })));
const GenresView = lazy(() => OtherViews().then((m) => ({ default: m.GenresView })));
const PlatformsView = lazy(() => OtherViews().then((m) => ({ default: m.PlatformsView })));
const ComingSoon = lazy(() => OtherViews().then((m) => ({ default: m.ComingSoon })));
const SavedView = lazy(() => PersonalViews().then((m) => ({ default: m.SavedView })));
const NotificationsView = lazy(() => PersonalViews().then((m) => ({ default: m.NotificationsView })));
const SettingsView = lazy(() => import("./views/SettingsView").then((m) => ({ default: m.SettingsView })));
const PerformanceView = lazy(() => import("./views/PerformanceView").then((m) => ({ default: m.PerformanceView })));
const HighlightsView = lazy(() => import("./views/HighlightsView").then((m) => ({ default: m.HighlightsView })));
const TrackedView = lazy(() => import("./views/TrackedView").then((m) => ({ default: m.TrackedView })));
const RecapView = lazy(() => import("./views/RecapView").then((m) => ({ default: m.RecapView })));
const FeedbackView = lazy(() => import("./views/FeedbackView").then((m) => ({ default: m.FeedbackView })));
const GuideView = lazy(() => import("./views/GuideView").then((m) => ({ default: m.GuideView })));
const RecordsView = lazy(() => import("./views/RecordsView").then((m) => ({ default: m.RecordsView })));
const UpdatesView = lazy(() => import("./views/UpdatesView").then((m) => ({ default: m.UpdatesView })));
const DowntimeView = lazy(() => import("./views/DowntimeView").then((m) => ({ default: m.DowntimeView })));
const LifetimeView = lazy(() => import("./views/LifetimeView").then((m) => ({ default: m.LifetimeView })));

/**
 * After the first page is up, quietly load the other pages' code and their default data so switching tabs is instant.
 * It waits until the open page's own queries are back and then asks two at a time, so it never slows the first screen
 * (it used to fire nine queries at once 1.5 seconds after start, while the Overview was often still loading).
 */
function warmUp(isCancelled: () => boolean): void {
  void ItemsViews(); void OtherViews(); void PersonalViews();
  const queue: Parameters<typeof prefetch>[0][] = [
    { view: "items", limit: 200 },
    { view: "items", limit: 500 },
    { view: "items", limit: 200, contentTypes: ["video", "short", "clip"] },
    { view: "topics", limit: 200 },
    { view: "creators", limit: 200 },
    { view: "genres" },
    { view: "status" },
    { view: "tracked" },
    { view: "highlights" },
  ];
  const worker = async (): Promise<void> => {
    for (let q = queue.shift(); q && !isCancelled(); q = queue.shift()) await prefetch(q);
  };
  const start = Date.now();
  const tryStart = () => {
    if (isCancelled()) return;
    // Give the open page up to 15 seconds to finish its own loading first.
    if (pageLoadsInFlight() > 0 && Date.now() - start < 15_000) { setTimeout(tryStart, 300); return; }
    void worker(); void worker();
  };
  tryStart();
}

/**
 * The last confirmed sign-in, so a returning person goes straight to their page (and its saved data) instead of a
 * "Starting…" screen while the backend is asked. It's checked again right away; the database enforces every role,
 * this only decides which screen shows first. Waiting or removed logins are never remembered.
 */
const AUTH_KEY = "ui.lastAuth";
const REMEMBERED_ROLES = new Set(["owner", "co_owner", "viewer"]);
function rememberedAuth(): AuthStatus | null {
  try {
    const a = JSON.parse(localStorage.getItem(AUTH_KEY) ?? "null") as AuthStatus | null;
    return a && a.configured && a.signedIn && REMEMBERED_ROLES.has(String(a.role)) ? a : null;
  } catch {
    return null;
  }
}

const LAST_SECTION_KEY = "ui.lastSection";
const SIDEBAR_KEY = "ui.sidebarCollapsed";

export function App() {
  // First launch on this PC opens the Guide; after that, the page you were on last.
  const [active, setActive] = useState(() => localStorage.getItem(LAST_SECTION_KEY) ?? "guide");
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem(SIDEBAR_KEY) === "1");
  const [version, setVersion] = useState<string | null>(null);
  const [auth, setAuthState] = useState<AuthStatus | null>(rememberedAuth);
  const setAuth = useCallback((a: AuthStatus) => {
    setAuthState(a);
    if (a.configured && a.signedIn && REMEMBERED_ROLES.has(String(a.role))) localStorage.setItem(AUTH_KEY, JSON.stringify(a));
    else localStorage.removeItem(AUTH_KEY);
  }, []);
  const [theme, setTheme] = useTheme();
  const [refreshKey, setRefreshKey] = useState(0);
  const [unread, setUnread] = useState(0);
  const [keysOpen, setKeysOpen] = useState(false);
  // Home screen: once per app launch (sessionStorage is cleared when the app closes).
  const [homeOpen, setHomeOpenRaw] = useState(() => !sessionStorage.getItem("ui.homeSeen"));
  const setHomeOpen = useCallback((v: boolean) => { if (!v) sessionStorage.setItem("ui.homeSeen", "1"); setHomeOpenRaw(v); }, []);
  const [notesClosed, setNotesClosed] = useState<string | null>(null);
  const [fullscreen, setFullscreen] = useFullscreen();
  const lastUnread = useRef<number | null>(null);

  useEffect(() => installClickSounds(), []);
  useEffect(() => { enterTab(active); }, [active]);
  // A brand-new install opens the Guide instead of "What's new" (there is nothing "new" to someone who just arrived).
  const [firstLaunch] = useState(() => localStorage.getItem(LAST_SECTION_KEY) === null);
  useEffect(() => { if (firstLaunch && version) { markWhatsNewSeen(version); localStorage.setItem(LAST_SECTION_KEY, "guide"); } }, [firstLaunch, version]);
  const notes = version && !firstLaunch && notesClosed !== version ? pendingWhatsNew(version) : null;

  useEffect(() => {
    // Offline with a remembered sign-in: keep showing the saved pages rather than the "not configured" screen.
    void window.desktop.auth.status().then(setAuth).catch(() => { if (!rememberedAuth()) setAuth({ configured: false, signedIn: false, email: null, role: null }); });
  }, [setAuth]);

  useEffect(() => {
    void window.desktop?.getAppInfo().then((i) => setVersion(i.version));
  }, []);

  const select = useCallback((id: string) => {
    setActive(id);
    document.querySelector(".content")?.scrollTo({ top: 0 });
    localStorage.setItem(LAST_SECTION_KEY, id);
  }, []);

  const toggleSidebar = useCallback(() => {
    setCollapsed((c) => {
      localStorage.setItem(SIDEBAR_KEY, c ? "0" : "1");
      return !c;
    });
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLElement && (e.target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(e.target.tagName));
      if (e.key === "?" && !typing && !e.ctrlKey && !e.altKey) { setKeysOpen((v) => !v); e.preventDefault(); return; }
      if (!e.ctrlKey || e.altKey) return;
      if (e.key.toLowerCase() === "r") { setRefreshKey((k) => k + 1); e.preventDefault(); return; }
      if (e.key === ",") select("settings");
      else if (e.key.toLowerCase() === "k") select("search");
      else if (e.key.toLowerCase() === "b") toggleSidebar();
      else if (/^[1-9]$/.test(e.key)) {
        const s = SECTIONS.filter((x) => x.shortcut === `Ctrl+${e.key}`)[0];
        if (s) select(s.id);
      } else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [select, toggleSidebar]);

  // Tray menu and notification clicks ask the window to open a section.
  useEffect(() => window.desktop.on("navigate", (id) => { if (id && SECTIONS.some((s) => s.id === id)) select(id); }), [select]);

  // Unread alert badge: refresh on start, when the main process sees new alerts, and every 10 minutes.
  const signedIn = Boolean(auth?.signedIn);
  useEffect(() => {
    if (!signedIn) return;
    const load = () => void window.desktop.query({ view: "alerts", limit: 1 }).then((r) => {
      if (r.view !== "alerts") return;
      if (lastUnread.current !== null && r.unread > lastUnread.current) play("alert");
      lastUnread.current = r.unread;
      setUnread(r.unread);
    }).catch(() => undefined);
    load();
    const off = window.desktop.on("alerts-changed", () => { load(); setRefreshKey((k) => k + (active === "notifications" ? 1 : 0)); });
    const t = setInterval(load, 10 * 60_000);
    return () => { off(); clearInterval(t); };
  }, [signedIn, active]);

  // Usage sync: this login's minutes and time per page go to the cloud every 5 minutes (Lifetime page, and the owner's
  // view of each shared login). Failures are silent; the counters keep going on this PC.
  useEffect(() => {
    if (!signedIn) return;
    const sync = () => void window.desktop.usageSync(tabSeconds()).catch(() => undefined);
    const first = setTimeout(sync, 20_000);
    const t = setInterval(sync, 5 * 60_000);
    return () => { clearTimeout(first); clearInterval(t); };
  }, [signedIn]);

  // Keyed on signed-in (not the whole status), so confirming a remembered sign-in doesn't play the sound twice.
  const authKnown = auth !== null;
  useEffect(() => {
    if (!authKnown) return;
    if (!signedIn) { clearDataCache(); return; }
    play("open");
    let cancelled = false;
    const t = setTimeout(() => warmUp(() => cancelled), 800);
    return () => { cancelled = true; clearTimeout(t); };
  }, [authKnown, signedIn]);

  const isAdmin = auth?.role === "owner" || auth?.role === "co_owner";
  const section = SECTIONS.find((s) => s.id === active && (!s.adminOnly || isAdmin)) ?? SECTIONS[0]!;

  if (!auth) return <div className="login-wrap"><span className="faint">Starting…</span></div>;
  if (!auth.signedIn) return <DowntimeProvider><Login status={auth} onDone={setAuth} /></DowntimeProvider>;
  if (auth.role === "pending" || auth.role === "none") {
    const pending = auth.role === "pending";
    return (
      <div className="login-wrap">
        <section className="card" style={{ maxWidth: 480 }}>
          <div className="card-title" style={{ marginBottom: 8 }}>{pending ? "Waiting for approval" : "This login has no access"}</div>
          <p className="muted small">{pending
            ? `Your request for ${auth.email ?? "this login"} has been sent. The owner approves new people by hand. Check back later: press "Check again", or just open the app again later.`
            : `${auth.email ?? "This account"} isn't one of the app's people (it may have been removed). Ask the owner for access.`}</p>
          <span style={{ display: "flex", gap: 8 }}>
            {pending && <button className="btn primary" onClick={() => void window.desktop.auth.status().then(setAuth)}><Icon name="refresh" size={14} />Check again</button>}
            <button className="btn" onClick={() => void window.desktop.auth.signOut().then(setAuth)}><Icon name="logout" size={14} />Sign out</button>
          </span>
        </section>
      </div>
    );
  }
  const role = auth.role ?? "owner";

  const views: Record<string, ReactNode> = {
    overview: <><ErrorBoundary label="Messages" compact><Paused feature="overview.messages" compact><MessagesBoard /></Paused></ErrorBoundary><Overview go={select} unread={unread} /></>,
    "trending-now": <TrendingNowView />,
    emerging: <EmergingView />,
    videos: <VideosView />,
    topics: <TopicsView />,
    creators: <CreatorsView />,
    genres: <GenresView />,
    platforms: <PlatformsView />,
    search: <SearchView />,
    ai: <ComingSoon title="AI Insights" icon="ai" lines={["Plain-English summaries of what's changing, cross-platform topic matching and trend explanations.", "Turns on once the Anthropic API key is added (capped at $4 a month)."]} />,
    performance: <PerformanceView />,
    highlights: <HighlightsView />,
    tracked: <TrackedView />,
    saved: <SavedView go={select} />,
    notifications: <NotificationsView onUnread={setUnread} />,
    recap: <RecapView />,
    feedback: <FeedbackView />,
    settings: <SettingsView email={auth.email} theme={theme} onTheme={setTheme} onSignedOut={setAuth} version={version} go={select} />,
    records: <RecordsView />,
    updates: <UpdatesView go={select} />,
    downtime: <DowntimeView />,
    lifetime: <LifetimeView email={auth.email} go={select} />,
    guide: <GuideView go={select} />,
  };

  return (
    <RoleContext.Provider value={role}>
    <DowntimeProvider page={section.id}>
    <SavedProvider>
    <ProfileProvider>
    <div className="shell">
      <Sidebar active={section.id} collapsed={collapsed} theme={theme} version={version} onSelect={select} onToggle={toggleSidebar} onTheme={setTheme} badges={{ notifications: unread }} />
      <main className="content">
        <ErrorBoundary label="Update check" compact><UpdateBanner /></ErrorBoundary>
        <header className="content-header">
          <div>
            <h1>{section.label}</h1>
            <div className="sub faint small">{section.blurb}</div>
          </div>
          <div className="header-actions">
            {role === "co_owner" && <span className="badge" title="You have the owner's powers, except making or removing co-owners">Co-owner</span>}
            <ErrorBoundary label="Level" compact><LevelChip onOpen={() => select("lifetime")} /></ErrorBoundary>
            <span className="live-pill"><span className="pulse" />Live data</span>
            <button className="icon-btn" onClick={() => setKeysOpen(true)} title="Keyboard shortcuts (?)" aria-label="Keyboard shortcuts"><Icon name="keyboard" size={16} /></button>
            <button className="icon-btn" onClick={() => setFullscreen(!fullscreen)} title={fullscreen ? "Leave full screen (F11 or Esc)" : "Full screen (F11)"} aria-label="Toggle full screen"><Icon name="fullscreen" size={16} /></button>
            <button className="btn" onClick={() => setRefreshKey((k) => k + 1)} title="Reload this page's data (Ctrl+R)"><Icon name="refresh" size={15} />Refresh</button>
          </div>
        </header>
        <div key={`${section.id}#${refreshKey}`}>
          <ErrorBoundary label={section.label}>
          <Suspense fallback={<p className="muted pad">Loading…</p>}>
          {/* Downtime: a paused page shows only the "being fixed" cover (the Downtime menu itself can never be paused). */}
          {section.id === "downtime" ? views[section.id] : <Paused feature={section.id} label={section.label}>{views[section.id] ?? (
            <section className="card" style={{ maxWidth: 560 }}>
              <div className="card-title" style={{ marginBottom: 8 }}><Icon name={section.id} size={16} />{section.label} is coming soon</div>
              <p className="muted small" style={{ margin: 0 }}>This section needs data sources that aren't connected yet. It will show real data once they are; no sample or placeholder numbers are ever shown.</p>
            </section>
          )}</Paused>}
          </Suspense>
          </ErrorBoundary>
        </div>
      </main>
      <Home email={auth.email} onClose={() => setHomeOpen(false)} open={homeOpen} />
      {keysOpen && <CheatSheet onClose={() => setKeysOpen(false)} />}
      {!keysOpen && !homeOpen && notes && <WhatsNew notes={notes} onClose={() => { markWhatsNewSeen(notes.version); setNotesClosed(notes.version); }} />}
    </div>
    </ProfileProvider>
    </SavedProvider>
    </DowntimeProvider>
    </RoleContext.Provider>
  );
}

/** The start-up home screen, unless the owner has paused it (or the whole app) in Downtime. */
function Home({ email, open, onClose }: { email: string | null; open: boolean; onClose(): void }) {
  const { paused } = useDowntime();
  if (!open || paused.has("home") || paused.has("all")) return null;
  return <ErrorBoundary label="Home" compact><HomeScreen email={email} onStart={onClose} /></ErrorBoundary>;
}
