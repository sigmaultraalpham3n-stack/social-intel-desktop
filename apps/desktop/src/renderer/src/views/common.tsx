import { STAGE_LABEL } from "../lib/format";

export function StageBadge({ stage }: { stage: unknown }) {
  if (typeof stage !== "string") return <span className="badge muted">No stage yet</span>;
  return <span className={`badge stage-${stage}`}>{STAGE_LABEL[stage] ?? stage}</span>;
}

const CONF_HELP: Record<string, string> = {
  high: "4+ snapshots in 48 h",
  moderate: "3 snapshots in 48 h",
  low: "Few snapshots or estimated from lifetime average",
  insufficient: "Not enough data to measure growth yet",
};
export function Confidence({ value }: { value: unknown }) {
  const v = typeof value === "string" ? value : "insufficient";
  return <span className={`conf conf-${v}`} title={CONF_HELP[v]}>{v === "insufficient" ? "Insufficient data" : `${v[0]!.toUpperCase()}${v.slice(1)} confidence`}</span>;
}

export function Status({ loading, error, empty, onRetry }: { loading: boolean; error: string | null; empty: boolean; onRetry(): void }) {
  if (loading) return <p className="muted pad">Loading…</p>;
  if (error) return <p className="error pad">{error} <button className="link" onClick={onRetry}>Retry</button></p>;
  if (empty) return <p className="muted pad">No data yet. Collections run automatically; check back after the next run.</p>;
  return null;
}

export function Chips<T extends string>({ value, options, onChange }: { value: T | ""; options: [T | "", string][]; onChange(v: T | ""): void }) {
  return (
    <div className="chips">
      {options.map(([v, label]) => (
        <button key={v || "all"} className={`chip${value === v ? " on" : ""}`} onClick={() => onChange(v)}>{label}</button>
      ))}
    </div>
  );
}

export const open = (url: unknown) => {
  if (typeof url === "string") void window.desktop.openExternal(url);
};
