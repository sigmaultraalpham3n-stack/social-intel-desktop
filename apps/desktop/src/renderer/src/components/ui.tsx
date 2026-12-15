import { useState, type CSSProperties, type ReactNode } from "react";
import { Icon } from "./Icons";
import { platformColor } from "../lib/colors";
import { PLATFORM_LABEL } from "../lib/format";

/** Remembers which collapsible cards are folded on this PC (localStorage ui.folded). */
function readFolded(): Record<string, boolean> {
  try { return JSON.parse(localStorage.getItem("ui.folded") ?? "{}") as Record<string, boolean>; } catch { return {}; }
}
export function useFolded(key: string | undefined, startFolded = false): [boolean, () => void] {
  const [folded, setFolded] = useState(() => (key ? (readFolded()[key] ?? startFolded) : false));
  const toggle = () => {
    if (!key) return;
    const next = !folded;
    setFolded(next);
    try { localStorage.setItem("ui.folded", JSON.stringify({ ...readFolded(), [key]: next })); } catch { /* storage full: keep it for this session */ }
  };
  return [folded, toggle];
}

export function Card({ title, sub, icon, right, className = "", span, i = 0, children, style, collapseKey }: {
  title?: ReactNode; sub?: ReactNode; icon?: string; right?: ReactNode; className?: string; span?: number; i?: number; children: ReactNode; style?: CSSProperties;
  /** Makes the card fold up when its title is clicked; the key remembers the choice on this PC. */
  collapseKey?: string;
}) {
  const [folded, toggle] = useFolded(collapseKey);
  const titleEl = title && <div className="card-title">{icon && <span className="ico"><Icon name={icon} size={15} /></span>}{title}</div>;
  return (
    <section className={`card ${span ? `span-${span}` : ""} ${className}${folded ? " folded" : ""}`} style={{ ["--i" as string]: i, ...style }}>
      {(title || right) && (
        <div className="card-head">
          {collapseKey ? (
            <button className="card-fold" onClick={toggle} aria-expanded={!folded} title={folded ? "Show" : "Hide"}>
              <span className="card-fold-chev" aria-hidden><Icon name="chevronRight" size={14} /></span>
              <div>{titleEl}{sub && !folded && <div className="card-sub">{sub}</div>}</div>
            </button>
          ) : (
            <div>
              {titleEl}
              {sub && <div className="card-sub">{sub}</div>}
            </div>
          )}
          {!folded && right}
        </div>
      )}
      {!folded && children}
    </section>
  );
}

export function Delta({ value, suffix = "" }: { value: number | null; suffix?: string }) {
  if (value === null) return <span className="delta flat">n/a</span>;
  const cls = value > 0.0001 ? "up" : value < -0.0001 ? "down" : "flat";
  return <span className={`delta ${cls}`}>{cls === "up" ? "▲" : cls === "down" ? "▼" : "•"} {Math.abs(value).toLocaleString(undefined, { maximumFractionDigits: 1 })}{suffix}</span>;
}

export function PlatformTag({ id }: { id: unknown }) {
  return (
    <span className="badge" style={{ color: platformColor(id), background: `color-mix(in srgb, ${platformColor(id)} 14%, transparent)` }}>
      {PLATFORM_LABEL[String(id)] ?? String(id)}
    </span>
  );
}

export function Dot({ color }: { color: string }) {
  return <span className="pdot" style={{ background: color, boxShadow: `0 0 8px ${color}` }} />;
}

export function Legend({ items }: { items: { label: string; color: string }[] }) {
  return (
    <div className="legend">
      {items.map((x) => <span key={x.label}><i style={{ background: x.color }} />{x.label}</span>)}
    </div>
  );
}

export function Empty({ children, height }: { children: ReactNode; height?: number }) {
  return <div className="empty" style={height ? { minHeight: height } : undefined}>{children}</div>;
}

export function Switch({ on, onChange, label, disabled = false }: { on: boolean; onChange(v: boolean): void; label: string; disabled?: boolean }) {
  return (
    <button className={`switch${on ? " on" : ""}`} role="switch" aria-checked={on} aria-label={label} disabled={disabled} onClick={() => onChange(!on)}>
      <span />
    </button>
  );
}
