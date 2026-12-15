import { useId } from "react";
import type { BannerDef } from "@sid/shared";

/**
 * Draws a profile banner from its definition: a dark base, the two colours and one of eight generated patterns.
 * Pure SVG (no image files), so all 63 banners cost nothing to ship and look sharp at any size.
 */
export function BannerArt({ banner, className = "" }: { banner: BannerDef; className?: string }) {
  const uid = useId().replace(/:/g, "");
  const [a, b, base] = banner.colors;
  const g = `bg-${uid}`, glow = `gl-${uid}`;
  return (
    <svg className={`banner-art ${className}`} viewBox="0 0 600 160" preserveAspectRatio="xMidYMid slice" aria-hidden>
      <defs>
        <linearGradient id={g} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={base} />
          <stop offset="1" stopColor={mix(base, a)} />
        </linearGradient>
        <radialGradient id={glow} cx="0.75" cy="0.2" r="0.8">
          <stop offset="0" stopColor={a} stopOpacity="0.55" />
          <stop offset="1" stopColor={a} stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="600" height="160" fill={`url(#${g})`} />
      <rect width="600" height="160" fill={`url(#${glow})`} />
      <Pattern kind={banner.pattern} a={a} b={b} uid={uid} />
    </svg>
  );
}

/** A dark colour nudged a little towards the accent, for the base gradient's far end. */
function mix(base: string, accent: string): string {
  const p = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const [x, y] = [p(base), p(accent)];
  return `#${x.map((v, i) => Math.round(v * 0.72 + y[i]! * 0.28).toString(16).padStart(2, "0")).join("")}`;
}

function Pattern({ kind, a, b, uid }: { kind: BannerDef["pattern"]; a: string; b: string; uid: string }) {
  switch (kind) {
    case "waves":
      return (
        <g fill="none" strokeWidth="3" strokeLinecap="round">
          {[0, 1, 2, 3, 4].map((i) => (
            <path key={i} d={`M -20 ${70 + i * 18} C 100 ${30 + i * 18}, 200 ${120 + i * 14}, 320 ${70 + i * 16} S 520 ${20 + i * 20}, 640 ${80 + i * 14}`}
              stroke={i % 2 ? b : a} strokeOpacity={0.85 - i * 0.13} />
          ))}
        </g>
      );
    case "grid":
      return (
        <g>
          <circle cx="430" cy="78" r="46" fill={a} fillOpacity="0.9" />
          {[0, 1, 2, 3].map((i) => <rect key={i} x="380" y={70 + i * 9} width="100" height={2 + i} fill="#000" fillOpacity="0.45" />)}
          <g stroke={b} strokeOpacity="0.7" strokeWidth="1.4">
            {Array.from({ length: 13 }, (_, i) => <line key={`v${i}`} x1={300} y1={110} x2={-300 + i * 100} y2={170} />)}
            {[112, 120, 132, 148, 168].map((y) => <line key={`h${y}`} x1="0" y1={y} x2="600" y2={y} />)}
          </g>
        </g>
      );
    case "rays":
      return (
        <g>
          {Array.from({ length: 14 }, (_, i) => {
            const t = (i / 14) * Math.PI;
            return <path key={i} d={`M 600 0 L ${600 - Math.cos(t) * 900} ${Math.sin(t) * 900} L ${600 - Math.cos(t + 0.09) * 900} ${Math.sin(t + 0.09) * 900} Z`} fill={i % 2 ? a : b} fillOpacity="0.22" />;
          })}
          <circle cx="600" cy="0" r="60" fill={b} fillOpacity="0.5" />
        </g>
      );
    case "orbs":
      return (
        <g>
          <defs>
            <radialGradient id={`o1-${uid}`}><stop offset="0" stopColor={a} /><stop offset="1" stopColor={a} stopOpacity="0" /></radialGradient>
            <radialGradient id={`o2-${uid}`}><stop offset="0" stopColor={b} /><stop offset="1" stopColor={b} stopOpacity="0" /></radialGradient>
          </defs>
          <circle cx="120" cy="40" r="110" fill={`url(#o1-${uid})`} opacity="0.8" />
          <circle cx="360" cy="140" r="130" fill={`url(#o2-${uid})`} opacity="0.7" />
          <circle cx="540" cy="50" r="80" fill={`url(#o1-${uid})`} opacity="0.6" />
          {[[60, 120, 4], [250, 30, 3], [470, 120, 5], [560, 140, 3], [300, 80, 2]].map(([x, y, r]) => <circle key={`${x}`} cx={x} cy={y} r={r} fill="#fff" fillOpacity="0.7" />)}
        </g>
      );
    case "peaks":
      return (
        <g>
          <path d="M0 160 L0 110 L90 60 L170 115 L260 40 L360 120 L450 70 L540 110 L600 80 L600 160 Z" fill={a} fillOpacity="0.45" />
          <path d="M0 160 L0 130 L120 90 L220 140 L330 85 L430 135 L520 100 L600 125 L600 160 Z" fill={b} fillOpacity="0.55" />
          <path d="M0 160 L0 150 L150 125 L300 155 L450 128 L600 150 L600 160 Z" fill="#000" fillOpacity="0.35" />
        </g>
      );
    case "crown":
      return (
        <g>
          <g fill="none" stroke={a} strokeOpacity="0.35" strokeWidth="1">
            {[40, 70, 100, 130].map((r) => <circle key={r} cx="470" cy="80" r={r} />)}
          </g>
          <path d="M 420 108 L 410 52 L 445 78 L 470 40 L 495 78 L 530 52 L 520 108 Z" fill={a} />
          <rect x="420" y="110" width="100" height="10" rx="3" fill={b} />
          {[[410, 46], [470, 34], [530, 46]].map(([x, y]) => <circle key={x} cx={x} cy={y} r="6" fill={b} />)}
          <Sparkles color="#fff" />
        </g>
      );
    case "flask":
      return (
        <g>
          {[[80, 120, 10], [140, 60, 6], [210, 110, 14], [300, 40, 8], [360, 130, 5], [560, 40, 9]].map(([x, y, r]) => (
            <circle key={x} cx={x} cy={y} r={r} fill="none" stroke={b} strokeOpacity="0.7" strokeWidth="2" />
          ))}
          <path d="M 455 30 L 485 30 L 485 70 L 520 128 Q 525 138 512 138 L 428 138 Q 415 138 420 128 L 455 70 Z" fill="none" stroke={a} strokeWidth="5" strokeLinejoin="round" />
          <path d="M 437 108 L 503 108 L 515 128 Q 518 134 510 134 L 430 134 Q 422 134 425 128 Z" fill={a} fillOpacity="0.85" />
        </g>
      );
    case "star":
      return (
        <g>
          <circle cx="470" cy="80" r="70" fill={a} fillOpacity="0.18" />
          <path d={starPath(470, 80, 54, 22)} fill={a} />
          <path d={starPath(470, 80, 30, 12)} fill={b} />
          <Sparkles color={b} />
        </g>
      );
  }
}

function Sparkles({ color }: { color: string }) {
  return (
    <g fill={color}>
      {[[60, 40, 6], [160, 110, 4], [250, 50, 5], [330, 120, 3], [580, 130, 4], [380, 30, 3]].map(([x, y, r]) => <path key={x} d={starPath(x!, y!, r! * 2, r! * 0.5, 4)} opacity="0.85" />)}
    </g>
  );
}

function starPath(cx: number, cy: number, outer: number, inner: number, points = 5): string {
  const pts: string[] = [];
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 ? inner : outer;
    const t = (Math.PI * i) / points - Math.PI / 2;
    pts.push(`${(cx + Math.cos(t) * r).toFixed(1)},${(cy + Math.sin(t) * r).toFixed(1)}`);
  }
  return `M${pts.join("L")}Z`;
}
