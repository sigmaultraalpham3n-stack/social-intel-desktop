import { useState } from "react";
import { niceMax, smoothPath, useSvgId, useWidth } from "./base";

export interface LineSeries { label: string; color: string; points: [number, number][] }

const fmtTick = (t: number, spanH: number) => {
  const d = new Date(t);
  return spanH > 48
    ? d.toLocaleDateString(undefined, { month: "short", day: "numeric" })
    : spanH > 8 ? d.toLocaleTimeString(undefined, { hour: "numeric" })
    : d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
};

/**
 * Time-series line chart with a soft area fill, gridlines, time axis and a hover crosshair.
 * Points are [epoch ms, value]; gaps in collection simply show as straight segments.
 */
export function LineChart({ series, height = 180, yMax, format = (v) => v.toLocaleString(), empty = "Not enough history yet." }: {
  series: LineSeries[]; height?: number; yMax?: number; format?(v: number): string; empty?: string;
}) {
  const [ref, w] = useWidth<HTMLDivElement>(520);
  const gid = useSvgId("lc");
  const [hover, setHover] = useState<number | null>(null);
  const all = series.flatMap((s) => s.points);
  if (all.length < 2) return <div ref={ref} className="empty" style={{ minHeight: height }}>{empty}</div>;

  const pad = { l: 48, r: 12, t: 10, b: 24 };
  const iw = Math.max(10, w - pad.l - pad.r);
  const ih = height - pad.t - pad.b;
  const t0 = Math.min(...all.map((p) => p[0]));
  const t1 = Math.max(...all.map((p) => p[0]));
  const span = Math.max(1, t1 - t0);
  const top = yMax ?? niceMax(Math.max(...all.map((p) => p[1])) * 1.05);
  const lo = yMax !== undefined ? 0 : Math.min(0, ...all.map((p) => p[1]));
  const x = (t: number) => pad.l + ((t - t0) / span) * iw;
  const y = (v: number) => pad.t + ih - ((v - lo) / Math.max(1e-9, top - lo)) * ih;
  const ticksY = [0, 0.25, 0.5, 0.75, 1].map((f) => lo + f * (top - lo));
  const nX = Math.max(2, Math.min(6, Math.floor(iw / 110)));
  const ticksX = Array.from({ length: nX }, (_, i) => t0 + (i / (nX - 1)) * span);
  const spanH = span / 3_600_000;

  const near = (s: LineSeries, t: number) => s.points.reduce((b, p) => (Math.abs(p[0] - t) < Math.abs(b[0] - t) ? p : b), s.points[0]!);

  return (
    <div ref={ref} style={{ position: "relative" }}>
      <svg className="chart" width={w} height={height} role="img"
        onMouseMove={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          const px = e.clientX - r.left;
          setHover(px < pad.l || px > pad.l + iw ? null : t0 + ((px - pad.l) / iw) * span);
        }}
        onMouseLeave={() => setHover(null)}>
        <defs>
          {series.map((s, i) => (
            <linearGradient key={i} id={`${gid}-${i}`} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor={s.color} stopOpacity={0.28} />
              <stop offset="100%" stopColor={s.color} stopOpacity={0} />
            </linearGradient>
          ))}
        </defs>
        {ticksY.map((v, i) => (
          <g key={i}>
            <line x1={pad.l} x2={pad.l + iw} y1={y(v)} y2={y(v)} stroke="var(--border)" strokeDasharray={i === 0 ? undefined : "3 4"} />
            <text x={pad.l - 8} y={y(v) + 4} textAnchor="end">{format(v)}</text>
          </g>
        ))}
        {ticksX.map((t, i) => (
          <text key={i} x={x(t)} y={height - 6} textAnchor={i === 0 ? "start" : i === nX - 1 ? "end" : "middle"}>{fmtTick(t, spanH)}</text>
        ))}
        {series.map((s, i) => {
          const pts = s.points.map(([t, v]) => [x(t), y(v)] as [number, number]);
          if (pts.length === 0) return null;
          const line = smoothPath(pts);
          const area = `${line} L${pts[pts.length - 1]![0]},${y(lo)} L${pts[0]![0]},${y(lo)} Z`;
          return (
            <g key={s.label}>
              {series.length === 1 && <path d={area} fill={`url(#${gid}-${i})`} className="fade-in" />}
              <path d={line} fill="none" stroke={s.color} strokeWidth={2.2} pathLength={1} className="draw" style={{ filter: `drop-shadow(0 0 6px ${s.color})` }} />
              {pts.length <= 40 && pts.map(([px, py], j) => <circle key={j} cx={px} cy={py} r={2.2} fill={s.color} />)}
            </g>
          );
        })}
        {hover !== null && (
          <g>
            <line x1={x(hover)} x2={x(hover)} y1={pad.t} y2={pad.t + ih} stroke="var(--text-3)" strokeDasharray="2 3" />
            {series.map((s) => { const p = near(s, hover); return <circle key={s.label} cx={x(p[0])} cy={y(p[1])} r={4.5} fill={s.color} stroke="var(--surface)" strokeWidth={2} />; })}
          </g>
        )}
      </svg>
      {hover !== null && (
        <div className="tooltip" style={{ position: "absolute", left: Math.min(Math.max(0, x(hover) + 12), w - 220), top: 4, pointerEvents: "none" }}>
          <b>{new Date(near(series.find((s) => s.points.length)!, hover)[0]).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</b>
          {series.map((s) => <div key={s.label}><span style={{ color: s.color }}>●</span> {s.label}: {format(near(s, hover)[1])}</div>)}
        </div>
      )}
    </div>
  );
}
