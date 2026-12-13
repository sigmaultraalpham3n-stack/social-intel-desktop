import { useCallback, useEffect, useState } from "react";
import { SECTIONS } from "./sections";
import { Sidebar } from "./components/Sidebar";

const LAST_SECTION_KEY = "ui.lastSection";
const SIDEBAR_KEY = "ui.sidebarCollapsed";

export function App() {
  const [active, setActive] = useState(() => localStorage.getItem(LAST_SECTION_KEY) ?? "overview");
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem(SIDEBAR_KEY) === "1");
  const [version, setVersion] = useState<string | null>(null);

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

  return (
    <div className="shell">
      <Sidebar active={section.id} collapsed={collapsed} onSelect={select} onToggle={toggleSidebar} />
      <main className="content">
        <header className="content-header">
          <h1>{section.label}</h1>
          <span className="muted">{version ? `v${version}` : ""}</span>
        </header>
        <section className="empty-state">
          <p>This section has not been built yet.</p>
          <p className="muted">
            It will be connected to real collected data in Step 8. No sample or placeholder analytics are shown.
          </p>
        </section>
      </main>
    </div>
  );
}
