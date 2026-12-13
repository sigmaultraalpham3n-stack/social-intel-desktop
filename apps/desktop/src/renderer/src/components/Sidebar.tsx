import { SECTIONS, type SectionDef } from "../sections";

interface Props {
  active: string;
  collapsed: boolean;
  onSelect(id: string): void;
  onToggle(): void;
}

const GROUPS: SectionDef["group"][] = ["Discover", "Analyze", "Personal", "System"];

export function Sidebar({ active, collapsed, onSelect, onToggle }: Props) {
  return (
    <nav className={`sidebar${collapsed ? " collapsed" : ""}`} aria-label="Main navigation">
      <div className="sidebar-top">
        {!collapsed && <span className="brand">Social Intel</span>}
        <button className="icon-btn" onClick={onToggle} title="Collapse sidebar (Ctrl+B)" aria-label="Toggle sidebar">
          {collapsed ? "»" : "«"}
        </button>
      </div>
      {GROUPS.map((g) => (
        <div key={g} className="nav-group">
          {!collapsed && <div className="nav-group-label">{g}</div>}
          {SECTIONS.filter((s) => s.group === g).map((s) => (
            <button
              key={s.id}
              className={`nav-item${s.id === active ? " active" : ""}`}
              onClick={() => onSelect(s.id)}
              title={s.shortcut ? `${s.label} (${s.shortcut})` : s.label}
              aria-current={s.id === active ? "page" : undefined}
            >
              <span className="nav-icon" aria-hidden>
                {s.icon}
              </span>
              {!collapsed && <span className="nav-label">{s.label}</span>}
            </button>
          ))}
        </div>
      ))}
    </nav>
  );
}
