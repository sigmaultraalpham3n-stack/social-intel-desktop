import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { SavedEntityType } from "@sid/validation";
import { usePause } from "./downtime";

interface SavedCtx { has(type: SavedEntityType, id: string): boolean; toggle(type: SavedEntityType, id: string): void }

const Ctx = createContext<SavedCtx>({ has: () => false, toggle: () => undefined });

/** Keeps the set of saved things for the whole app so every star stays in sync. */
export function SavedProvider({ children }: { children: ReactNode }) {
  const [ids, setIds] = useState<Set<string>>(new Set());
  useEffect(() => {
    let cancelled = false;
    window.desktop.saved.ids().then((list) => { if (!cancelled) setIds(new Set(list)); }).catch(() => undefined);
    return () => { cancelled = true; };
  }, []);
  const has = useCallback((type: SavedEntityType, id: string) => ids.has(`${type}:${id}`), [ids]);
  const toggle = useCallback((type: SavedEntityType, id: string) => {
    const key = `${type}:${id}`;
    const next = !ids.has(key);
    const apply = (on: boolean) => setIds((s) => { const n = new Set(s); if (on) n.add(key); else n.delete(key); return n; });
    apply(next); // optimistic; rolled back if the save fails
    window.desktop.saved.set(type, id, next).catch(() => apply(!next));
  }, [ids]);
  const value = useMemo(() => ({ has, toggle }), [has, toggle]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSaved(): SavedCtx {
  return useContext(Ctx);
}

const isUuid = (v: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

/** Star toggle. Renders nothing for rows without a real id. */
export function Star({ type, id, size = 18 }: { type: SavedEntityType; id: unknown; size?: number }) {
  const { has, toggle } = useSaved();
  const pause = usePause("saved.star");
  if (typeof id !== "string" || !isUuid(id)) return null;
  const on = has(type, id);
  return (
    <button className={`star${on ? " on" : ""}`} disabled={pause !== null} onClick={(e) => { e.stopPropagation(); toggle(type, id); }}
      title={pause ? `Saving is being fixed: back soon${pause.note ? `. ${pause.note}` : ""}` : on ? "Remove from Saved" : "Save"} aria-label={on ? "Remove from Saved" : "Save"} aria-pressed={on}>
      <svg width={size} height={size} viewBox="0 0 24 24" fill={on ? "currentColor" : "none"} stroke="currentColor" strokeWidth={1.8} strokeLinejoin="round">
        <path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z" />
      </svg>
    </button>
  );
}
