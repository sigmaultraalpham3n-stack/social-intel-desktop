import type { CSSProperties, ReactNode } from "react";
import { Icon } from "./Icons";
import { platformColor } from "../lib/colors";
import { PLATFORM_LABEL } from "../lib/format";

export function Card({ title, sub, icon, right, className = "", span, i = 0, children, style }: {
  title?: ReactNode; sub?: ReactNode; icon?: string; right?: ReactNode; className?: string; span?: number; i?: number; children: ReactNode; style?: CSSProperties;
}) {
  return (
    <section className={`card ${span ? `span-${span}` : ""} ${className}`} style={{ ["--i" as string]: i, ...style }}>
      {(title || right) && (
        <div className="card-head">
          <div>
            {title && <div className="card-title">{icon && <span className="ico"><Icon name={icon} size={15} /></span>}{title}</div>}
            {sub && <div className="card-sub">{sub}</div>}
          </div>
          {right}
        </div>
      )}
      {children}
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
