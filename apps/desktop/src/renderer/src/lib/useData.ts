import { useEffect, useState } from "react";
import type { DataQuery, DataResult } from "@sid/validation";

interface State<T> { data: T | null; error: string | null; loadedKey: string | null }

/** Loads a named query through the main process. `loading` is derived, so no state is set synchronously in effects. */
export function useData<T extends DataResult>(query: DataQuery) {
  const key = JSON.stringify(query);
  const [nonce, setNonce] = useState(0);
  const [state, setState] = useState<State<T>>({ data: null, error: null, loadedKey: null });
  const runKey = `${key}#${nonce}`;
  useEffect(() => {
    let cancelled = false;
    window.desktop
      .query(JSON.parse(key) as DataQuery)
      .then((r) => { if (!cancelled) setState({ data: r as T, error: null, loadedKey: runKey }); })
      .catch(() => { if (!cancelled) setState((s) => ({ ...s, error: "Could not load data. Check your internet connection and try again.", loadedKey: runKey })); });
    return () => { cancelled = true; };
  }, [key, runKey]);
  return { data: state.data, error: state.error, loading: state.loadedKey !== runKey, reload: () => setNonce((n) => n + 1) };
}
