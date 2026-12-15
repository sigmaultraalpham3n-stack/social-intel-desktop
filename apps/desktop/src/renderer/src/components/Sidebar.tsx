import type React from "react";
import { SECTIONS, type SectionDef } from "../sections";
import { Icon } from "./Icons";
import type { Theme } from "../lib/theme";
import { useIsAdmin } from "../lib/role";
import { useDowntime } from "../lib/downtime";
import { useFolded } from "./ui";

interface Props {
  active: string;
  collapsed: boolean;
  theme: Theme;
  version: string | null;
  onSelect(id: string): void;
  onToggle(): void;
  onTheme(t: Theme): void;
  badges?: Record<string, number>;
}

const GROUPS: SectionDef["group"][] = ["Start", "Discover", "Analyze", "Personal", "System"];
/** Groups that fold up when their label is clicked (remembered on this PC). */
const FOLDABLE = new Set<SectionDef["group"]>(["Analyze", "System"]);

export function Sidebar({ active, collapsed, theme, version, onSelect, onToggle, onTheme, badges = {} }: Props) {
  const isAdmin = useIsAdmin();
  const { paused } = useDowntime();
  const all = paused.has("all");
  return (
    <nav className={`sidebar${collapsed ? " collapsed" : ""}`} aria-label="Main navigation">
      <div className="sidebar-top">
        {!collapsed && <span className="brand"><span className="brand-mark" />Trendscope</span>}
        <button className="icon-btn" onClick={onToggle} title="Collapse sidebar (Ctrl+B)" aria-label="Toggle sidebar">
          <Icon name={collapsed ? "chevronRight" : "chevronLeft"} size={16} />
        </button>
      </div>
      {GROUPS.map((g) => (
        <NavGroup key={g} group={g} collapsed={collapsed}>
          {(folded) => SECTIONS.filter((s) => s.group === g && (!s.adminOnly || isAdmin) && (!folded || s.id === active)).map((s) => (
            <button
              key={s.id}
              className={`nav-item${s.id === active ? " active" : ""}`}
              onClick={() => onSelect(s.id)}
              title={s.shortcut ? `${s.label} (${s.shortcut})` : s.label}
              aria-current={s.id === active ? "page" : undefined}
            >
              <span className="nav-icon" aria-hidden><Icon name={s.id} size={17} /></span>
              {!collapsed && <span className="nav-label">{s.label}</span>}
              {s.id !== "downtime" && (all || paused.has(s.id)) && <span className="nav-paused" title="Being fixed (paused in Downtime)" aria-label="paused"><Icon name="downtime" size={12} /></span>}
              {s.id === "downtime" && paused.size > 0 && <span className="nav-badge" aria-label={`${paused.size} paused`}>{paused.size}</span>}
              {(badges[s.id] ?? 0) > 0 && <span className="nav-badge" aria-label={`${badges[s.id]} unread`}>{badges[s.id]! > 99 ? "99+" : badges[s.id]}</span>}
            </button>
          ))}
        </NavGroup>
      ))}
      <div className="sidebar-foot">
        <button className="icon-btn" onClick={() => onTheme(theme === "dark" ? "light" : "dark")} title={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"} aria-label="Toggle theme">
          <Icon name={theme === "dark" ? "sun" : "moon"} size={16} />
        </button>
        {!collapsed && <span className="faint tiny">{version ? `v${version}` : ""}</span>}
      </div>
    </nav>
  );
}

/** One sidebar group. Analyze and System fold up when their label is clicked; the open page always stays visible. */
function NavGroup({ group, collapsed, children }: { group: SectionDef["group"]; collapsed: boolean; children(folded: boolean): React.ReactNode }) {
  const foldable = FOLDABLE.has(group);
  const [folded, toggle] = useFolded(foldable ? `nav.${group}` : undefined);
  const shut = foldable && folded && !collapsed;
  return (
    <div className={`nav-group${shut ? " folded" : ""}`}>
      {!collapsed && (foldable ? (
        <button className="nav-group-label nav-group-toggle" onClick={toggle} aria-expanded={!folded} title={folded ? `Show ${group}` : `Hide ${group}`}>
          {group}<span className="nav-group-chev" aria-hidden><Icon name="chevronRight" size={11} /></span>
        </button>
      ) : <div className="nav-group-label">{group}</div>)}
      {children(shut)}
    </div>
  );
}
