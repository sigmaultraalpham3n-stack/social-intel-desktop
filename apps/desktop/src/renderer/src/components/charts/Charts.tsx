import type { ReactNode } from "react";
import { niceMax, smoothPath, useSvgId, useTip, useWidth } from "./base";

/* ------------------------------------------------------------------ Sparkline */
export function Sparkline({ values, color = "var(--accent)", height = 44, fill = true, bars = false }: {
  values: number[]; color?: string; height?: number; fill?: boolean; bars?: boolean;
}) {
  const [ref, w] = useWidth<HTMLDivElement>(200);
  const id = useSvgId("spk");
  if (values.length === 0) return <div ref={ref} style={{ height }} />;
  const max = Math.max(...values, 1e-9);
  const min = bars ? 0 : Math.min(...values);
  const span = max - min || 1;
  const pad = 3;
  if (bars) {
    const bw = Math.min(w / values.length, 28);
    return (
      <div ref={ref}>
        <svg className="chart" width={w} height={height}>
          {values.map((v, i) => {
            const h = Math.max(2, ((v - min) / span) * (height - pad));
            return <rect key={i} className="grow-y" style={{ ["--i" as string]: i }} x={i * bw + bw * 0.18} y={height - h} width={bw * 0.64} height={h} rx={Math.min(3, bw * 0.3)} fill={color} opacity={0.35 + 0.65 * (v / max)} />;
          })}
        </svg>
      </div>
    );
  }
  const pts: [number, number][] = values.map((v, i) => [values.length === 1 ? w / 2 : (i / (values.length - 1)) * w, pad + (1 - (v - min) / span) * (height - pad * 2)]);
  const line = smoothPath(pts);
  return (
    <div ref={ref}>
      <svg className="chart" width={w} height={height}>
        <defs>
          <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity={0.35} />
            <stop offset="100%" stopColor={color} stopOpacity={0} />
          </linearGradient>
        </defs>
        {fill && <path className="fade-in" d={`${line} L${w},${height} L0,${height} Z`} fill={`url(#${id})`} />}
        <path className="draw" pathLength={1} d={line} fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" style={{ filter: `drop-shadow(0 0 6px ${color})` }} />
      </svg>
    </div>
  );
}

/* ------------------------------------------------------------------ Stream graph */
export interface Series { key: string; label: string; color: string; values: number[] }

/** Stacked, centred ("silhouette") streams with smooth edges. */
export function StreamGraph({ series, ticks, height = 260, unit = "items" }: { series: Series[]; ticks: string[]; height?: number; unit?: string }) {
  const [ref, w] = useWidth<HTMLDivElement>(800);
  const tip = useTip();
  const n = ticks.length;
  const top = 10, bottom = 26;
  const ih = height - top - bottom;
  if (n < 2 || series.length === 0) return <div ref={ref} className="empty" style={{ height }}>Not enough history yet</div>;
  const totals = ticks.map((_, i) => series.reduce((s, se) => s + (se.values[i] ?? 0), 0));
  const max = Math.max(1, ...totals);
  const x = (i: number) => (i / (n - 1)) * w;
  const y = (v: number) => top + ih / 2 - (v / max) * (ih / 2) * 0.96;
  const bounds: number[][] = [totals.map((t) => -t / 2)];
  for (const s of series) bounds.push(bounds[bounds.length - 1]!.map((l, i) => l + (s.values[i] ?? 0)));
  const layers = series.map((s, si) => {
    const lo = bounds[si]!;
    const hi = bounds[si + 1]!;
    const upperPts: [number, number][] = hi.map((v, i) => [x(i), y(v)]);
    const lowerPts: [number, number][] = lo.map((v, i) => [x(i), y(v)]).reverse() as [number, number][];
    const d = `${smoothPath(upperPts)} L${lowerPts[0]![0]},${lowerPts[0]![1]} ${smoothPath(lowerPts).slice(1)} Z`;
    return { s, d, upper: smoothPath(upperPts) };
  });
  const step = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(w / 90))));
  return (
    <div ref={ref} style={{ position: "relative" }}>
      <svg className="chart" width={w} height={height}>
        <defs>
          {layers.map(({ s }) => (
            <linearGradient key={s.key} id={`sg-${s.key}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={s.color} stopOpacity={0.95} />
              <stop offset="100%" stopColor={s.color} stopOpacity={0.45} />
            </linearGradient>
          ))}
        </defs>
        {[0.25, 0.5, 0.75].map((f) => <line key={f} className="gridline" x1={0} x2={w} y1={top + ih * f} y2={top + ih * f} />)}
        {ticks.map((t, i) => (i % step === 0 ? <line key={`v${i}`} className="gridline" x1={x(i)} x2={x(i)} y1={top} y2={top + ih} /> : null))}
        {layers.map(({ s, d }, i) => (
          <path key={s.key} className="fade-in hoverable" style={{ ["--i" as string]: i, filter: `drop-shadow(0 0 14px color-mix(in srgb, ${s.color} calc(var(--glow) * 100%), transparent))` }}
            d={d} fill={`url(#sg-${s.key})`}
            onMouseMove={(e) => {
              const rect = (e.currentTarget.ownerSVGElement as SVGSVGElement).getBoundingClientRect();
              const idx = Math.max(0, Math.min(n - 1, Math.round(((e.clientX - rect.left) / w) * (n - 1))));
              tip.show(e, <><b>{s.label}</b>{ticks[idx]}: {s.values[idx] ?? 0} {unit}</>);
            }}
            onMouseLeave={tip.hide} />
        ))}
        {layers.map(({ s, upper }, i) => <path key={`l${s.key}`} className="draw" pathLength={1} style={{ ["--i" as string]: i }} d={upper} fill="none" stroke="rgba(255,255,255,0.35)" strokeWidth={0.8} pointerEvents="none" />)}
        {ticks.map((t, i) => (i % step === 0 ? <text key={`t${i}`} x={Math.min(Math.max(x(i), 16), w - 16)} y={height - 6} textAnchor="middle">{t}</text> : null))}
      </svg>
      {tip.node}
    </div>
  );
}

/* ------------------------------------------------------------------ Donut */
export interface Slice { label: string; value: number; color: string }

export function Donut({ slices, size = 180, thickness = 18, center }: { slices: Slice[]; size?: number; thickness?: number; center?: ReactNode }) {
  const tip = useTip();
  const total = slices.reduce((s, x) => s + x.value, 0);
  const r = size / 2 - thickness / 2 - 4;
  const C = 2 * Math.PI * r;
  const gap = slices.length > 1 ? 3 : 0;
  let acc = 0;
  return (
    <div style={{ position: "relative", width: size, height: size, flexShrink: 0 }}>
      <svg className="chart" width={size} height={size} style={{ transform: "rotate(-90deg)" }}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--surface-2)" strokeWidth={thickness} />
        {total > 0 && slices.map((s, i) => {
          const len = (s.value / total) * C;
          const off = acc;
          acc += len;
          return (
            <circle key={s.label} className="hoverable" cx={size / 2} cy={size / 2} r={r} fill="none" stroke={s.color} strokeWidth={thickness} strokeLinecap="butt"
              strokeDasharray={`${Math.max(0, len - gap)} ${C}`} strokeDashoffset={-off}
              style={{ filter: `drop-shadow(0 0 6px color-mix(in srgb, ${s.color} calc(var(--glow) * 100%), transparent))`, animation: `donut 1100ms cubic-bezier(.4,0,.2,1) both`, animationDelay: `${i * 90 + 150}ms`, ["--len" as string]: `${Math.max(0, len - gap)}`, ["--C" as string]: `${C}` }}
              onMouseMove={(e) => tip.show(e, <><b>{s.label}</b>{s.value.toLocaleString()} ({((100 * s.value) / total).toFixed(1)}%)</>)} onMouseLeave={tip.hide} />
          );
        })}
      </svg>
      {center && <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", textAlign: "center" }}>{center}</div>}
      {tip.node}
    </div>
  );
}

/* ------------------------------------------------------------------ Gauge (semicircle) */
export function Gauge({ value, max, size = 200, color = "var(--accent)", label, sub }: { value: number; max: number; size?: number; color?: string; label: ReactNode; sub?: ReactNode }) {
  const id = useSvgId("gauge");
  const r = size / 2 - 14;
  const cx = size / 2, cy = size / 2 + 4;
  const frac = max > 0 ? Math.max(0, Math.min(1, value / max)) : 0;
  const arc = (f: number) => {
    const a = Math.PI * (1 - f);
    return [cx + r * Math.cos(a), cy - r * Math.sin(a)] as const;
  };
  const [ex, ey] = arc(1);
  const [sx, sy] = arc(0);
  const ticks = Array.from({ length: 21 }, (_, i) => i / 20);
  return (
    <div style={{ position: "relative", width: size, height: size / 2 + 34 }}>
      <svg className="chart" width={size} height={size / 2 + 20}>
        <defs>
          <linearGradient id={id} x1="0" x2="1" y1="0" y2="0">
            <stop offset="0%" stopColor="var(--good)" />
            <stop offset="70%" stopColor="var(--warn)" />
            <stop offset="100%" stopColor="var(--bad)" />
          </linearGradient>
        </defs>
        {ticks.map((t) => {
          const a = Math.PI * (1 - t);
          const r1 = r + 9, r2 = r + (Math.round(t * 20) % 5 === 0 ? 16 : 12);
          return <line key={t} x1={cx + r1 * Math.cos(a)} y1={cy - r1 * Math.sin(a)} x2={cx + r2 * Math.cos(a)} y2={cy - r2 * Math.sin(a)} stroke="var(--border-strong)" strokeWidth={1} />;
        })}
        <path d={`M${sx},${sy} A${r},${r} 0 0 1 ${ex},${ey}`} fill="none" stroke="var(--surface-2)" strokeWidth={12} strokeLinecap="round" />
        {frac > 0 && (
          <path className="draw" pathLength={1} d={`M${sx},${sy} A${r},${r} 0 0 1 ${ex},${ey}`} fill="none" stroke={`url(#${id})`} strokeWidth={12} strokeLinecap="round"
            style={{ strokeDasharray: `${frac} 1`, strokeDashoffset: 0, animation: "gauge 1300ms cubic-bezier(.4,0,.2,1) both", animationDelay: "200ms" }} />
        )}
        {frac === 0 && <circle cx={sx} cy={sy} r={6} fill={color} />}
      </svg>
      <div style={{ position: "absolute", left: 0, right: 0, top: size / 2 - 22, textAlign: "center" }}>
        <div className="kpi-value">{label}</div>
        {sub && <div className="faint small">{sub}</div>}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ Radial bars ("momentum radar") */
export interface RadialBar { label: string; value: number; max: number; color: string; detail?: ReactNode }

export function RadialBars({ bars, size = 230 }: { bars: RadialBar[]; size?: number }) {
  const tip = useTip();
  const c = size / 2;
  const ring = Math.min(16, (size / 2 - 30) / Math.max(1, bars.length) - 4);
  return (
    <div style={{ position: "relative", width: size, height: size, flexShrink: 0 }}>
      <svg className="chart" width={size} height={size}>
        <g className="spin-slow" opacity={0.6}>
          <circle cx={c} cy={c} r={size / 2 - 3} fill="none" stroke="var(--border-strong)" strokeDasharray="2 6" />
        </g>
        {bars.map((b, i) => {
          const r = size / 2 - 18 - i * (ring + 5);
          const C = 2 * Math.PI * r;
          const f = b.max > 0 ? Math.max(0.015, Math.min(1, b.value / b.max)) * 0.75 : 0;
          return (
            <g key={b.label} transform={`rotate(-90 ${c} ${c})`}>
              <circle cx={c} cy={c} r={r} fill="none" stroke="var(--surface-2)" strokeWidth={ring} strokeDasharray={`${0.75 * C} ${C}`} strokeLinecap="round" />
              <circle className="hoverable" cx={c} cy={c} r={r} fill="none" stroke={b.color} strokeWidth={ring} strokeLinecap="round"
                strokeDasharray={`${f * C} ${C}`}
                style={{ filter: `drop-shadow(0 0 8px color-mix(in srgb, ${b.color} calc(var(--glow) * 100%), transparent))`, animation: "donut 1300ms cubic-bezier(.4,0,.2,1) both", animationDelay: `${i * 120 + 200}ms`, ["--C" as string]: `${C}` }}
                onMouseMove={(e) => tip.show(e, <><b>{b.label}</b>{b.detail ?? b.value}</>)} onMouseLeave={tip.hide} />
            </g>
          );
        })}
      </svg>
      {tip.node}
    </div>
  );
}

/* ------------------------------------------------------------------ Scatter / bubbles */
export interface Bubble { id: string; x: number; y: number; r: number; color: string; label: ReactNode; onClick?(): void }

/** Log-x / linear-y scatter of bubbles with soft glow; used for "growth speed vs size". */
export function BubbleScatter({ points, height = 320, xLabel, yLabel, xLog = true, yMax }: { points: Bubble[]; height?: number; xLabel: string; yLabel: string; xLog?: boolean; yMax?: number }) {
  const [ref, w] = useWidth<HTMLDivElement>(800);
  const tip = useTip();
  const left = 44, right = 16, top = 14, bottom = 34;
  const iw = w - left - right, ih = height - top - bottom;
  if (points.length === 0) return <div ref={ref} className="empty" style={{ height }}>Not enough data yet</div>;
  const fx = (v: number) => (xLog ? Math.log10(Math.max(1, v)) : v);
  const xs = points.map((p) => fx(p.x));
  const xMin = Math.min(...xs), xMax = Math.max(...xs, xMin + 1);
  const yTop = yMax ?? niceMax(Math.max(...points.map((p) => p.y), 1));
  const X = (v: number) => left + ((fx(v) - xMin) / (xMax - xMin)) * iw;
  const Y = (v: number) => top + (1 - v / yTop) * ih;
  const xTicks: number[] = [];
  if (xLog) for (let e = Math.floor(xMin); e <= Math.ceil(xMax); e++) xTicks.push(Math.pow(10, e));
  const fmt = (v: number) => (v >= 1e9 ? `${v / 1e9}B` : v >= 1e6 ? `${v / 1e6}M` : v >= 1e3 ? `${v / 1e3}K` : `${v}`);
  return (
    <div ref={ref} style={{ position: "relative" }}>
      <svg className="chart" width={w} height={height}>
        {[0, 0.25, 0.5, 0.75, 1].map((f) => (
          <g key={f}>
            <line className="gridline" x1={left} x2={w - right} y1={top + ih * f} y2={top + ih * f} />
            <text x={left - 8} y={top + ih * f + 3} textAnchor="end">{Math.round(yTop * (1 - f))}</text>
          </g>
        ))}
        {xTicks.filter((t) => fx(t) >= xMin - 0.01 && fx(t) <= xMax + 0.01).map((t) => (
          <g key={t}>
            <line className="gridline" x1={X(t)} x2={X(t)} y1={top} y2={top + ih} />
            <text x={X(t)} y={height - 16} textAnchor="middle">{fmt(t)}</text>
          </g>
        ))}
        <text x={left + iw / 2} y={height - 2} textAnchor="middle" style={{ fill: "var(--text-2)" }}>{xLabel}</text>
        <text x={12} y={top + ih / 2} textAnchor="middle" transform={`rotate(-90 12 ${top + ih / 2})`} style={{ fill: "var(--text-2)" }}>{yLabel}</text>
        {[...points].sort((a, b) => b.r - a.r).map((p, i) => (
          <circle key={p.id} className="pop hoverable" style={{ ["--i" as string]: i, cursor: p.onClick ? "pointer" : "default", filter: `drop-shadow(0 0 ${4 + p.r / 2}px color-mix(in srgb, ${p.color} calc(var(--glow) * 100%), transparent))` }}
            cx={X(p.x)} cy={Y(p.y)} r={p.r} fill={p.color} fillOpacity={0.55} stroke={p.color} strokeWidth={1.2}
            onMouseMove={(e) => tip.show(e, p.label)} onMouseLeave={tip.hide} onClick={p.onClick} />
        ))}
      </svg>
      {tip.node}
    </div>
  );
}

/* ------------------------------------------------------------------ Packed bubbles (topics) */
export interface PackItem { id: string; value: number; color: string; label: string; detail: ReactNode }

/** Greedy circle packing around the centre: big topics in the middle, small ones orbiting. */
export function BubblePack({ items, height = 380 }: { items: PackItem[]; height?: number }) {
  const [ref, w] = useWidth<HTMLDivElement>(800);
  const tip = useTip();
  if (items.length === 0) return <div ref={ref} className="empty" style={{ height }}>No topics yet</div>;
  const sorted = [...items].sort((a, b) => b.value - a.value);
  const maxV = sorted[0]!.value || 1;
  const area = w * height * 0.55;
  const totalV = sorted.reduce((s, x) => s + Math.max(x.value, maxV * 0.04), 0);
  const k = Math.sqrt(area / (Math.PI * totalV));
  const placed: { it: PackItem; x: number; y: number; r: number }[] = [];
  const cx = w / 2, cy = height / 2;
  for (const it of sorted) {
    const r = Math.max(9, k * Math.sqrt(Math.max(it.value, maxV * 0.04)));
    let best: [number, number] | null = null;
    for (let t = 0; t < 2400 && !best; t++) {
      const ang = t * 0.35;
      const rad = t * 0.9;
      const x = cx + rad * Math.cos(ang) * (w / height) * 0.75;
      const y = cy + rad * Math.sin(ang);
      if (x - r < 2 || x + r > w - 2 || y - r < 2 || y + r > height - 2) continue;
      if (placed.every((p) => Math.hypot(p.x - x, p.y - y) >= p.r + r + 3)) best = [x, y];
    }
    if (best) placed.push({ it, x: best[0], y: best[1], r });
  }
  return (
    <div ref={ref} style={{ position: "relative" }}>
      <svg className="chart" width={w} height={height}>
        {placed.map(({ it, x, y, r }, i) => (
          <g key={it.id} className="pop hoverable" style={{ ["--i" as string]: i }} onMouseMove={(e) => tip.show(e, <><b>{it.label}</b>{it.detail}</>)} onMouseLeave={tip.hide}>
            <circle cx={x} cy={y} r={r} fill={it.color} fillOpacity={0.18} stroke={it.color} strokeOpacity={0.8} strokeWidth={1.2}
              style={{ filter: `drop-shadow(0 0 ${r / 3}px color-mix(in srgb, ${it.color} calc(var(--glow) * 70%), transparent))` }} />
            {r > 22 && (
              <text x={x} y={y + 4} textAnchor="middle" style={{ fill: "var(--text)", fontSize: Math.min(15, Math.max(10, r / 3.6)), fontWeight: 600 }}>
                {it.label.length > r / 4 ? `${it.label.slice(0, Math.max(3, Math.floor(r / 4.2)))}…` : it.label}
              </text>
            )}
          </g>
        ))}
      </svg>
      {tip.node}
    </div>
  );
}

/* ------------------------------------------------------------------ Histogram */
export function Histogram({ values, bins = 20, max: maxIn, color = "var(--accent)", height = 120, label }: { values: number[]; bins?: number; max?: number; color?: string; height?: number; label(lo: number, hi: number): string }) {
  const [ref, w] = useWidth<HTMLDivElement>(400);
  const tip = useTip();
  const max = maxIn ?? Math.max(1, ...values);
  const counts = Array.from({ length: bins }, () => 0);
  for (const v of values) counts[Math.min(bins - 1, Math.floor((v / max) * bins))]! += 1;
  const top = Math.max(1, ...counts);
  const bw = w / bins;
  return (
    <div ref={ref} style={{ position: "relative" }}>
      <svg className="chart" width={w} height={height + 16}>
        {counts.map((c, i) => {
          const h = (c / top) * height;
          return (
            <rect key={i} className="grow-y hoverable" style={{ ["--i" as string]: i }} x={i * bw + 1.5} y={height - h} width={bw - 3} height={Math.max(h, c > 0 ? 2 : 0)} rx={3}
              fill={color} opacity={0.35 + 0.65 * (i / bins)}
              onMouseMove={(e) => tip.show(e, <><b>{label((i * max) / bins, ((i + 1) * max) / bins)}</b>{c} items</>)} onMouseLeave={tip.hide} />
          );
        })}
        <line className="gridline" x1={0} x2={w} y1={height + 0.5} y2={height + 0.5} />
        <text x={0} y={height + 13}>0</text>
        <text x={w} y={height + 13} textAnchor="end">{Math.round(max)}</text>
      </svg>
      {tip.node}
    </div>
  );
}

/* ------------------------------------------------------------------ Radar (spider) */
export interface RadarSeries { key: string; label: string; color: string; values: number[] /* 0..1 */ }

export function Radar({ axes, series, size = 300 }: { axes: string[]; series: RadarSeries[]; size?: number }) {
  const tip = useTip();
  const c = size / 2;
  const r = size / 2 - 42;
  const n = axes.length;
  const pt = (i: number, f: number): [number, number] => {
    const a = -Math.PI / 2 + (i / n) * Math.PI * 2;
    return [c + r * f * Math.cos(a), c + r * f * Math.sin(a)];
  };
  return (
    <div style={{ position: "relative", width: size, height: size, flexShrink: 0 }}>
      <svg className="chart" width={size} height={size}>
        {[0.25, 0.5, 0.75, 1].map((f) => (
          <polygon key={f} points={axes.map((_, i) => pt(i, f).join(",")).join(" ")} fill="none" stroke="var(--grid)" strokeWidth={1} />
        ))}
        {axes.map((a, i) => {
          const [x, y] = pt(i, 1);
          const [lx, ly] = pt(i, 1.17);
          return (
            <g key={a}>
              <line x1={c} y1={c} x2={x} y2={y} stroke="var(--grid)" />
              <text x={lx} y={ly + 3} textAnchor={Math.abs(lx - c) < 8 ? "middle" : lx > c ? "start" : "end"} style={{ fill: "var(--text-2)" }}>{a}</text>
            </g>
          );
        })}
        {series.map((s, si) => (
          <polygon key={s.key} className="pop hoverable" style={{ ["--i" as string]: si * 8, transformOrigin: `${c}px ${c}px`, transformBox: "view-box" }}
            points={s.values.map((v, i) => pt(i, Math.max(0.03, Math.min(1, v))).join(",")).join(" ")}
            fill={s.color} fillOpacity={0.18} stroke={s.color} strokeWidth={2}
            onMouseMove={(e) => tip.show(e, <b>{s.label}</b>)} onMouseLeave={tip.hide} />
        ))}
      </svg>
      {tip.node}
    </div>
  );
}

/* ------------------------------------------------------------------ Score ring */
export function ScoreRing({ score, size = 46, color = "var(--accent)" }: { score: number | null; size?: number; color?: string }) {
  const r = size / 2 - 4;
  const C = 2 * Math.PI * r;
  const f = score === null ? 0 : Math.max(0, Math.min(1, score / 100));
  return (
    <div className="score-ring" style={{ width: size, height: size }} title="Trend score 0 to 100">
      <svg width={size} height={size} style={{ transform: "rotate(-90deg)" }}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--surface-2)" strokeWidth={4} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={4} strokeLinecap="round" strokeDasharray={`${f * C} ${C}`}
          style={{ animation: "donut 1000ms cubic-bezier(.4,0,.2,1) both", ["--C" as string]: `${C}` }} />
      </svg>
      <span>{score === null ? "–" : Math.round(score)}</span>
    </div>
  );
}

/* ------------------------------------------------------------------ Bar list */
export function BarList({ rows, format = (v) => v.toLocaleString() }: { rows: { label: ReactNode; value: number; color: string; key: string; onClick?(): void }[]; format?(v: number): string }) {
  const max = Math.max(1e-9, ...rows.map((r) => r.value));
  return (
    <div className="barlist">
      {rows.map((r, i) => (
        <div key={r.key} className="barlist-row" style={{ cursor: r.onClick ? "pointer" : "default" }} onClick={r.onClick}>
          <span className="lbl">{r.label}</span>
          <span className="track"><span style={{ width: `${(100 * r.value) / max}%`, background: `linear-gradient(90deg, color-mix(in srgb, ${r.color} 55%, transparent), ${r.color})`, boxShadow: `0 0 10px color-mix(in srgb, ${r.color} calc(var(--glow) * 100%), transparent)`, ["--i" as string]: i }} /></span>
          <span className="tabnum small">{format(r.value)}</span>
        </div>
      ))}
    </div>
  );
}
