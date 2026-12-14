import { getPrefs, SPEED_SCALE } from "../../lib/prefs";
import { useEffect, useId as useReactId, useRef, useState, type ReactNode, type RefObject } from "react";

/** Measures an element's width so SVG charts render crisp text at any window size. */
export function useWidth<T extends HTMLElement>(fallback = 600): [RefObject<T | null>, number] {
  const ref = useRef<T>(null);
  const [w, setW] = useState(fallback);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      const cw = entries[0]?.contentRect.width;
      if (cw) setW((prev) => (Math.abs(cw - prev) > 1 ? Math.round(cw) : prev));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w];
}

interface TipState { x: number; y: number; content: ReactNode }

/** Lightweight hover tooltip shared by all charts. */
export function useTip() {
  const [tip, setTip] = useState<TipState | null>(null);
  const show = (e: React.MouseEvent, content: ReactNode) => setTip({ x: e.clientX + 14, y: e.clientY + 14, content });
  const hide = () => setTip(null);
  const node = tip ? (
    <div className="tooltip" style={{ left: Math.min(tip.x, window.innerWidth - 300), top: tip.y }}>{tip.content}</div>
  ) : null;
  return { node, show, hide };
}

/** Animated number that counts up from 0 when it first appears or when the value changes. */
export function CountUp({ value, format, duration = 1100 }: { value: number; format(n: number): string; duration?: number }) {
  const [shown, setShown] = useState(0);
  const from = useRef(0);
  useEffect(() => {
    const ms = Math.max(1, duration * SPEED_SCALE[getPrefs().speed]); // Instant: done on the first frame
    const start = performance.now();
    const a = from.current;
    let raf = 0;
    const step = (t: number) => {
      const p = Math.min(1, (t - start) / ms);
      const eased = 1 - Math.pow(1 - p, 3);
      const v = a + (value - a) * eased;
      setShown(v);
      if (p < 1) raf = requestAnimationFrame(step);
      else from.current = value;
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value, duration]);
  return <>{format(shown)}</>;
}

/** Smooth path through points (monotone-ish cubic). */
export function smoothPath(pts: [number, number][]): string {
  if (pts.length === 0) return "";
  if (pts.length === 1) return `M${pts[0]![0]},${pts[0]![1]}`;
  let d = `M${pts[0]![0]},${pts[0]![1]}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const [x0, y0] = pts[i]!;
    const [x1, y1] = pts[i + 1]!;
    const cx = (x0 + x1) / 2;
    d += ` C${cx},${y0} ${cx},${y1} ${x1},${y1}`;
  }
  return d;
}

/** Stable unique id for SVG gradients/filters, safe inside url(#...). */
export function useSvgId(prefix: string): string {
  return `${prefix}-${useReactId().replace(/[^a-zA-Z0-9]/g, "")}`;
}

export function niceMax(v: number): number {
  if (v <= 0) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  const n = v / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p;
}
