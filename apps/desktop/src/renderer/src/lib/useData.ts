import { useEffect, useState } from "react";
import type { DataQuery, DataResult } from "@sid/validation";

interface State<T> { data: T | null; error: string | null; loadedKey: string | null; fromCache: boolean }

/**
 * Stale-while-revalidate cache: a page shows the last real result for the same query straight away (from memory, or
 * from this PC's storage after a restart), then swaps in fresh data when the query returns. Nothing is ever invented:
 * cached rows are earlier real results, and `stale` tells the page they are being refreshed.
 */
const memory = new Map<string, { data: DataResult; at: number }>();
const DISK_MAX_AGE_MS = 3 * 86400_000;
const OLD_DISK_PREFIX = "cache.v1:"; // before 0.3.2 the cache was in localStorage, which was too small for the Overview
const DB_NAME = "trendscope-cache";
const STORE = "queries";

/**
 * The disk copy lives in IndexedDB (no 5 MB localStorage limit, so the Overview's 500 rows fit and show instantly
 * after a restart). It is read once into memory before the first render, so pages still read it synchronously.
 */
let dbPromise: Promise<IDBDatabase | null> | null = null;
function openDb(): Promise<IDBDatabase | null> {
  dbPromise ??= new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => { req.result.createObjectStore(STORE); };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return dbPromise;
}

function toDisk(key: string, data: DataResult): void {
  void openDb().then((db) => {
    if (!db) return;
    try {
      db.transaction(STORE, "readwrite").objectStore(STORE).put({ at: Date.now(), data }, key);
    } catch {
      // Disk full or the database went away: carry on with the memory cache.
    }
  });
}

/** Loads the saved results into memory. Call once before the first render; gives up after `timeoutMs`. */
export function hydrateDataCache(timeoutMs = 800): Promise<void> {
  for (let i = localStorage.length - 1; i >= 0; i--) {
    const k = localStorage.key(i);
    if (k?.startsWith(OLD_DISK_PREFIX)) localStorage.removeItem(k);
  }
  const read = openDb().then((db) => new Promise<void>((resolve) => {
    if (!db) { resolve(); return; }
    try {
      const store = db.transaction(STORE, "readonly").objectStore(STORE);
      const req = store.openCursor();
      req.onsuccess = () => {
        const cur = req.result;
        if (!cur) { resolve(); return; }
        const v = cur.value as { at?: number; data?: DataResult } | undefined;
        if (v?.data && typeof v.at === "number" && Date.now() - v.at <= DISK_MAX_AGE_MS && !memory.has(String(cur.key))) {
          memory.set(String(cur.key), { data: v.data, at: 0 }); // at 0: shown at once, but always refreshed
        }
        cur.continue();
      };
      req.onerror = () => resolve();
    } catch {
      resolve();
    }
  }));
  return Promise.race([read, new Promise<void>((r) => setTimeout(r, timeoutMs))]);
}

export function cached(key: string): DataResult | null {
  return memory.get(key)?.data ?? null;
}

/** Forgets every cached result (sign-out). */
export function clearDataCache(): void {
  memory.clear();
  void openDb().then((db) => {
    try { db?.transaction(STORE, "readwrite").objectStore(STORE).clear(); } catch { /* nothing saved */ }
  });
}

/** Queries running right now from pages (not prefetches), so background warm-up can wait for the first screen. */
let pageLoads = 0;
export function pageLoadsInFlight(): number {
  return pageLoads;
}

/** Fetches a query into the cache without rendering anything (used to warm the next likely pages). */
export function prefetch(q: DataQuery): Promise<void> {
  const key = JSON.stringify(q);
  const m = memory.get(key);
  if (m && Date.now() - m.at < 60_000) return Promise.resolve();
  return window.desktop.query(q).then((r) => { memory.set(key, { data: r, at: Date.now() }); toDisk(key, r); }).catch(() => undefined);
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
    pageLoads++;
    window.desktop
      .query(JSON.parse(key) as DataQuery)
      .finally(() => { pageLoads--; })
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
