import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { DOWNTIME_ALL, featureLabel, pauseFor, type DowntimePause } from "@sid/shared";
import type { DowntimeStatus } from "@sid/validation";
import { Icon } from "../components/Icons";
import { timeAgo } from "./format";
import { useIsAdmin } from "./role";

/**
 * Downtime: what the owner and co-owners have paused. Read from the cloud when the app opens, every 20 seconds while
 * the window is in view, whenever the window gets focus and on every page change, so a pause reaches everyone within
 * seconds and no update is needed. The last answer is remembered on this PC so a paused page never flashes on start.
 * The main process refuses paused actions too; this only decides what's drawn.
 */

const KEY = "ui.downtime";
const POLL_MS = 20_000;

interface DowntimeCtx {
  paused: ReadonlyMap<string, DowntimePause>;
  /** Re-read now (the Downtime menu calls it after a change, with the answer it already has). */
  refresh(next?: DowntimeStatus | null): void;
  /** Features an admin chose to look past on this run of the app. */
  bypassed: ReadonlySet<string>;
  bypass(feature: string): void;
}

const EMPTY = new Map<string, DowntimePause>();
const Ctx = createContext<DowntimeCtx>({ paused: EMPTY, refresh: () => undefined, bypassed: new Set(), bypass: () => undefined });

function remembered(): DowntimePause[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "[]") as unknown;
    return Array.isArray(v) ? (v as DowntimePause[]).filter((p) => p && typeof p.feature === "string") : [];
  } catch {
    return [];
  }
}

export function DowntimeProvider({ children, page }: { children: ReactNode; page?: string }) {
  const [list, setList] = useState<DowntimePause[]>(remembered);
  const [bypassed, setBypassed] = useState<ReadonlySet<string>>(() => new Set());

  const apply = useCallback((s: DowntimeStatus | null) => {
    if (!s) return; // offline or old backend: keep what we had
    setList(s.paused);
    try { localStorage.setItem(KEY, JSON.stringify(s.paused)); } catch { /* storage full: fine */ }
  }, []);
  const load = useCallback(() => {
    void window.desktop.downtime.status().then(apply).catch(() => undefined);
  }, [apply]);
  const refresh = useCallback((next?: DowntimeStatus | null) => {
    if (next === undefined) load(); else apply(next);
  }, [apply, load]);

  useEffect(() => {
    load();
    const tick = () => { if (document.visibilityState === "visible") load(); };
    const t = setInterval(tick, POLL_MS);
    window.addEventListener("focus", tick);
    return () => { clearInterval(t); window.removeEventListener("focus", tick); };
  }, [load]);
  // Switching pages re-checks too (cheap: one tiny call).
  const lastPage = useRef(page);
  useEffect(() => {
    if (page === lastPage.current) return; // the first check already ran on start
    lastPage.current = page;
    load();
  }, [page, load]);

  const value = useMemo<DowntimeCtx>(() => ({
    paused: list.length ? new Map(list.map((p) => [p.feature, p])) : EMPTY,
    refresh,
    bypassed,
    bypass: (f) => setBypassed((b) => new Set(b).add(f)),
  }), [list, refresh, bypassed]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useDowntime = () => useContext(Ctx);

/** The pause covering this feature (itself, its page or the whole app), or null. */
export function usePause(feature: string): DowntimePause | null {
  const { paused } = useContext(Ctx);
  return paused.size ? pauseFor(paused, feature) : null;
}

/**
 * Shows `children` normally, or the "being fixed" cover in their place while the feature is paused, so nothing under
 * it can be read or used. The owner and co-owners get an "Open anyway" button to check their fix.
 * `compact` is for a card or a button inside a page; the default fills the page.
 */
export function Paused({ feature, label, compact = false, inline = false, span, children }: { feature: string; label?: string; compact?: boolean; inline?: boolean; span?: number; children: ReactNode }) {
  const pause = usePause(feature);
  const { bypassed, bypass } = useDowntime();
  const isAdmin = useIsAdmin();
  if (!pause || (isAdmin && bypassed.has(pause.feature))) return <>{children}</>;
  // A button inside a toolbar: a small "being fixed" mark in its place, with the note on hover.
  if (inline) {
    return (
      <span className="downtime-pill" role="status" title={pause.note ? `Being fixed. ${pause.note}` : "Being fixed: back soon"}
        onClick={isAdmin ? () => bypass(pause.feature) : undefined}>
        <Icon name="downtime" size={12} />{label ?? featureLabel(feature)}: being fixed
      </span>
    );
  }
  return <DowntimeCover pause={pause} label={label ?? featureLabel(feature)} compact={compact} span={span} onBypass={isAdmin ? () => bypass(pause.feature) : undefined} />;
}

export function DowntimeCover({ pause, label, compact = false, span, onBypass }: { pause: DowntimePause; label: string; compact?: boolean; span?: number | undefined; onBypass?: (() => void) | undefined }) {
  const whole = pause.feature === DOWNTIME_ALL;
  return (
    <section className={`card downtime-cover${compact ? " compact" : ""}${span ? ` span-${span}` : ""}`} role="status" aria-live="polite">
      <div className="downtime-icon"><Icon name="downtime" size={compact ? 18 : 28} /></div>
      <div className="downtime-body">
        <div className="downtime-title">{whole ? "Trendscope is being fixed" : `${label} is being fixed`}</div>
        <p className="muted small">
          {whole ? "Everything is paused for a moment" : "It's paused for a moment"} while we fix it. It comes back by itself as soon as it's ready: no update or restart needed.
        </p>
        {pause.note && <p className="downtime-note">{pause.note}</p>}
        <span className="faint tiny">Paused {timeAgo(pause.since)}{onBypass && pause.by ? ` by ${pause.by}` : ""}</span>
        {onBypass && (
          <div style={{ marginTop: 10 }}>
            <button className="btn" onClick={onBypass} title="Only the owner and co-owners see this button">Open anyway (only you)</button>
          </div>
        )}
      </div>
    </section>
  );
}
