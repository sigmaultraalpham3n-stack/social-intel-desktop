import { useCallback, useEffect, useState, type ReactNode } from "react";
import type { AuthStatus } from "@sid/validation";
import { SECTIONS } from "./sections";
import { Sidebar } from "./components/Sidebar";
import { Icon } from "./components/Icons";
import { useTheme } from "./lib/theme";
import { Login } from "./views/Login";
import { EmergingView, SearchView, TrendingNowView, VideosView } from "./views/ItemsView";
import { ComingSoon, CreatorsView, GenresView, PlatformsView, TopicsView } from "./views/OtherViews";
import { Overview } from "./views/Overview";
import { SettingsView } from "./views/SettingsView";
import { PerformanceView } from "./views/PerformanceView";
import { HighlightsView } from "./views/HighlightsView";
import { TrackedView } from "./views/TrackedView";
import { NotificationsView, SavedView } from "./views/PersonalViews";
import { SavedProvider } from "./lib/saved";
import { UpdateBanner } from "./components/UpdateBanner";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { RoleContext } from "./lib/role";

const LAST_SECTION_KEY = "ui.lastSection";
const SIDEBAR_KEY = "ui.sidebarCollapsed";

export function App() {
  const [active, setActive] = useState(() => localStorage.getItem(LAST_SECTION_KEY) ?? "overview");
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem(SIDEBAR_KEY) === "1");
  const [version, setVersion] = useState<string | null>(null);
  const [auth, setAuth] = useState<AuthStatus | null>(null);
  const [theme, setTheme] = useTheme();
  const [refreshKey, setRefreshKey] = useState(0);
  const [unread, setUnread] = useState(0);

  useEffect(() => {
    void window.desktop.auth.status().then(setAuth).catch(() => setAuth({ configured: false, signedIn: false, email: null, role: null }));
  }, []);

  useEffect(() => {
    void window.desktop?.getAppInfo().then((i) => setVersion(i.version));
  }, []);

  const select = useCallback((id: string) => {
    setActive(id);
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
      if (!e.ctrlKey || e.altKey) return;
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
    const load = () => void window.desktop.query({ view: "alerts", limit: 1 }).then((r) => { if (r.view === "alerts") setUnread(r.unread); }).catch(() => undefined);
    load();
    const off = window.desktop.on("alerts-changed", () => { load(); setRefreshKey((k) => k + (active === "notifications" ? 1 : 0)); });
    const t = setInterval(load, 10 * 60_000);
    return () => { off(); clearInterval(t); };
  }, [signedIn, active]);

  const section = SECTIONS.find((s) => s.id === active) ?? SECTIONS[0]!;

  if (!auth) return <div className="login-wrap"><span className="faint">Starting…</span></div>;
  if (!auth.signedIn) return <Login status={auth} onDone={setAuth} />;
  if (auth.role === "none") {
    return (
      <div className="login-wrap">
        <section className="card" style={{ maxWidth: 460 }}>
          <div className="card-title" style={{ marginBottom: 8 }}>This login has no access</div>
          <p className="muted small">{auth.email ?? "This account"} isn't the owner or the shared viewer of this app. Ask the owner to share access with you.</p>
          <button className="btn" onClick={() => void window.desktop.auth.signOut().then(setAuth)}><Icon name="logout" size={14} />Sign out</button>
        </section>
      </div>
    );
  }
  const role = auth.role ?? "owner";

  const views: Record<string, ReactNode> = {
    overview: <Overview go={select} />,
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
    settings: <SettingsView email={auth.email} theme={theme} onTheme={setTheme} onSignedOut={setAuth} version={version} />,
  };

  return (
    <RoleContext.Provider value={role}>
    <SavedProvider>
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
            {role === "viewer" && <span className="badge" title="Shared view: you can change your own saved items, alerts and appearance only">View only</span>}
            <span className="live-pill"><span className="pulse" />Live data</span>
            <button className="btn" onClick={() => setRefreshKey((k) => k + 1)} title="Reload this page's data"><Icon name="refresh" size={15} />Refresh</button>
          </div>
        </header>
        <div key={`${section.id}#${refreshKey}`}>
          <ErrorBoundary label={section.label}>
          {views[section.id] ?? (
            <section className="card" style={{ maxWidth: 560 }}>
              <div className="card-title" style={{ marginBottom: 8 }}><Icon name={section.id} size={16} />{section.label} is coming soon</div>
              <p className="muted small" style={{ margin: 0 }}>This section needs data sources that aren't connected yet. It will show real data once they are; no sample or placeholder numbers are ever shown.</p>
            </section>
          )}
          </ErrorBoundary>
        </div>
      </main>
    </div>
    </SavedProvider>
    </RoleContext.Provider>
  );
}
