import { useEffect, useState } from "react";
import type { DataQuery, DataResult } from "@sid/validation";

interface State<T> { data: T | null; error: string | null; loadedKey: string | null; fromCache: boolean }

/**
 * Stale-while-revalidate cache: a page shows the last real result for the same query straight away (from memory, or
 * from this PC's storage after a restart), then swaps in fresh data when the query returns. Nothing is ever invented:
 * cached rows are earlier real results, and `stale` tells the page they are being refreshed.
 */
const memory = new Map<string, { data: DataResult; at: number }>();
const DISK_PREFIX = "cache.v1:";
const DISK_MAX_CHARS = 600_000; // localStorage is ~5 MB; keep each entry modest
const DISK_MAX_AGE_MS = 3 * 86400_000;

function fromDisk(key: string): DataResult | null {
  try {
    const raw = localStorage.getItem(DISK_PREFIX + key);
    if (!raw) return null;
    const v = JSON.parse(raw) as { at: number; data: DataResult };
    if (Date.now() - v.at > DISK_MAX_AGE_MS) return null;
    return v.data;
  } catch {
    return null;
  }
}

function toDisk(key: string, data: DataResult): void {
  try {
    const raw = JSON.stringify({ at: Date.now(), data });
    if (raw.length > DISK_MAX_CHARS) return;
    localStorage.setItem(DISK_PREFIX + key, raw);
  } catch {
    // Storage full: drop the cache and carry on without it.
    clearDataCache();
  }
}

export function cached(key: string): DataResult | null {
  const m = memory.get(key);
  if (m) return m.data;
  const d = fromDisk(key);
  if (d) memory.set(key, { data: d, at: 0 });
  return d;
}

/** Forgets every cached result (sign-out, or storage full). */
export function clearDataCache(): void {
  memory.clear();
  for (let i = localStorage.length - 1; i >= 0; i--) {
    const k = localStorage.key(i);
    if (k?.startsWith(DISK_PREFIX)) localStorage.removeItem(k);
  }
}

/** Fetches a query into the cache without rendering anything (used to warm the next likely pages). */
export function prefetch(q: DataQuery): void {
  const key = JSON.stringify(q);
  const m = memory.get(key);
  if (m && Date.now() - m.at < 60_000) return;
  void window.desktop.query(q).then((r) => { memory.set(key, { data: r, at: Date.now() }); toDisk(key, r); }).catch(() => undefined);
}

/** Loads a named query through the main process. `loading` is derived, so no state is set synchronously in effects. */
export function useData<T extends DataResult>(query: DataQuery) {
  const key = JSON.stringify(query);
  const [nonce, setNonce] = useState(0);
  const [state, setState] = useState<State<T>>(() => {
    const c = cached(key);
    return { data: (c as T | null) ?? null, error: null, loadedKey: null, fromCache: Boolean(c) };
  });
  const runKey = `${key}#${nonce}`;
  useEffect(() => {
    let cancelled = false;
    window.desktop
      .query(JSON.parse(key) as DataQuery)
      .then((r) => {
        memory.set(key, { data: r, at: Date.now() });
        toDisk(key, r);
        if (!cancelled) setState({ data: r as T, error: null, loadedKey: runKey, fromCache: false });
      })
      .catch(() => { if (!cancelled) setState((s) => ({ ...s, error: s.data ? null : "Could not load data. Check your internet connection and try again.", loadedKey: runKey })); });
    return () => { cancelled = true; };
  }, [key, runKey]);
  // A different query on the same component (filter change): show its cache, if any, until it loads.
  const data = state.loadedKey?.startsWith(`${key}#`) || state.fromCache ? state.data : ((cached(key) as T | null) ?? state.data);
  const busy = state.loadedKey !== runKey;
  // `loading` only while there is nothing to show; with cached rows the page renders them and `refreshing` is true.
  return { data, error: state.error, loading: busy && data === null, refreshing: busy && data !== null, reload: () => setNonce((n) => n + 1) };
}
