import { useCallback, useState } from "react";

export type Theme = "dark" | "light";
const KEY = "ui.theme";

function stored(): Theme {
  return localStorage.getItem(KEY) === "light" ? "light" : "dark";
}

/** Applies the saved theme before first paint (called from main.tsx). */
export function applyStoredTheme(): void {
  document.documentElement.dataset["theme"] = stored();
}

export function useTheme(): [Theme, (t: Theme) => void] {
  const [theme, setThemeState] = useState<Theme>(stored);
  const setTheme = useCallback((t: Theme) => {
    localStorage.setItem(KEY, t);
    document.documentElement.dataset["theme"] = t;
    setThemeState(t);
  }, []);
  return [theme, setTheme];
}
