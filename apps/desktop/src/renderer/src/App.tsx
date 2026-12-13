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

const LAST_SECTION_KEY = "ui.lastSection";
const SIDEBAR_KEY = "ui.sidebarCollapsed";

export function App() {
  const [active, setActive] = useState(() => localStorage.getItem(LAST_SECTION_KEY) ?? "overview");
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem(SIDEBAR_KEY) === "1");
  const [version, setVersion] = useState<string | null>(null);
  const [auth, setAuth] = useState<AuthStatus | null>(null);
  const [theme, setTheme] = useTheme();
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    void window.desktop.auth.status().then(setAuth).catch(() => setAuth({ configured: false, signedIn: false, email: null }));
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

  const section = SECTIONS.find((s) => s.id === active) ?? SECTIONS[0]!;

  if (!auth) return <div className="login-wrap"><span className="faint">Starting…</span></div>;
  if (!auth.signedIn) return <Login status={auth} onDone={setAuth} />;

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
    performance: <ComingSoon title="Your performance" icon="performance" lines={["Growth, reach and engagement for your own accounts.", "Turns on once you connect your own YouTube, Twitch or other accounts."]} />,
    saved: <ComingSoon title="Saved" icon="saved" lines={["Items, creators and searches you bookmark will collect here.", "Saving arrives in an upcoming step."]} />,
    notifications: <ComingSoon title="Notifications" icon="notifications" lines={["Alerts when something you watch starts breaking out.", "Alert rules arrive in an upcoming step."]} />,
    settings: <SettingsView email={auth.email} theme={theme} onTheme={setTheme} onSignedOut={setAuth} version={version} />,
  };

  return (
    <div className="shell">
      <Sidebar active={section.id} collapsed={collapsed} theme={theme} version={version} onSelect={select} onToggle={toggleSidebar} onTheme={setTheme} />
      <main className="content">
        <header className="content-header">
          <div>
            <h1>{section.label}</h1>
            <div className="sub faint small">{section.blurb}</div>
          </div>
          <div className="header-actions">
            <span className="live-pill"><span className="pulse" />Live data</span>
            <button className="btn" onClick={() => setRefreshKey((k) => k + 1)} title="Reload this page's data"><Icon name="refresh" size={15} />Refresh</button>
          </div>
        </header>
        <div key={`${section.id}#${refreshKey}`}>
          {views[section.id] ?? (
            <section className="card" style={{ maxWidth: 560 }}>
              <div className="card-title" style={{ marginBottom: 8 }}><Icon name={section.id} size={16} />{section.label} is coming soon</div>
              <p className="muted small" style={{ margin: 0 }}>This section needs data sources that aren't connected yet. It will show real data once they are; no sample or placeholder numbers are ever shown.</p>
            </section>
          )}
        </div>
      </main>
    </div>
  );
}
