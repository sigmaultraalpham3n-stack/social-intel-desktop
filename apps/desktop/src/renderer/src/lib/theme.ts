import { useCallback, useSyncExternalStore } from "react";
import { DEFAULT_THEME, THEME_BY_ID, type ThemeDef } from "@sid/shared";

/**
 * Colour themes (2026-12-15: 34 themes). The chosen theme id is kept on this PC (applied before first paint, no flash)
 * and in the person's profile (so it follows them to other PCs; see ThemeSync in lib/profile.tsx).
 * "Trendscope Dark" and "Trendscope Light" are the stylesheet's own palettes; every other theme sets the colour
 * tokens on <html> from its eight colours, and [data-theme] still says whether it's a dark or light theme.
 */
export type Theme = "dark" | "light";
const KEY = "ui.colorTheme";
const OLD_KEY = "ui.theme";

const TOKENS = ["--bg", "--bg-grad-1", "--bg-grad-2", "--surface", "--surface-2", "--surface-hover", "--border", "--border-strong", "--text", "--text-2", "--text-3", "--accent", "--accent-2", "--accent-soft", "--grid"];

/** The CSS colour tokens for a theme; empty for the two built-in palettes. Pure, for tests. */
export function themeTokens(t: ThemeDef): Record<string, string> {
  if (t.id === "theme.dark" || t.id === "theme.light") return {};
  const mix = (a: string, b: string, pct: number) => `color-mix(in srgb, ${a} ${pct}%, ${b})`;
  const alpha = (c: string, pct: number) => `color-mix(in srgb, ${c} ${pct}%, transparent)`;
  return {
    "--bg": t.bg,
    "--bg-grad-1": alpha(t.accent, 10),
    "--bg-grad-2": alpha(t.accent2, 6),
    "--surface": t.surface,
    "--surface-2": mix(t.surface, t.text, 95),
    "--surface-hover": mix(t.surface, t.text, 91),
    "--border": mix(t.surface, t.text, 88),
    "--border-strong": mix(t.surface, t.text, 80),
    "--text": t.text,
    "--text-2": t.sub,
    "--text-3": mix(t.sub, t.bg, 62),
    "--accent": t.accent,
    "--accent-2": t.accent2,
    "--accent-soft": alpha(t.accent, t.mode === "light" ? 12 : 16),
    "--grid": alpha(t.text, t.mode === "light" ? 7 : 6),
  };
}

function storedId(): string {
  const id = localStorage.getItem(KEY);
  if (id && THEME_BY_ID.has(id)) return id;
  return localStorage.getItem(OLD_KEY) === "light" ? "theme.light" : DEFAULT_THEME;
}

/** Puts a theme on <html> without saving it (also used for the hover preview in the picker). */
export function paintTheme(id: string): void {
  const t = THEME_BY_ID.get(id) ?? THEME_BY_ID.get(DEFAULT_THEME)!;
  const el = document.documentElement;
  el.dataset["theme"] = t.mode;
  const tokens = themeTokens(t);
  for (const k of TOKENS) {
    if (tokens[k]) el.style.setProperty(k, tokens[k]);
    else el.style.removeProperty(k);
  }
}

let current = typeof localStorage === "undefined" ? DEFAULT_THEME : storedId();
type Listener = (fromServer: boolean) => void;
const listeners = new Set<Listener>();

/** Applies the saved theme before first paint (called from main.tsx). */
export function applyStoredTheme(): void {
  paintTheme(current);
}

export const getThemeId = () => current;

/** Chooses a theme: paints it, remembers it on this PC and tells listeners (fromServer = it came from the profile). */
export function setThemeId(id: string, fromServer = false): void {
  if (!THEME_BY_ID.has(id)) return;
  current = id;
  localStorage.setItem(KEY, id);
  localStorage.setItem(OLD_KEY, THEME_BY_ID.get(id)!.mode);
  paintTheme(id);
  for (const l of listeners) l(fromServer);
}

export function onThemeChange(l: Listener): () => void {
  listeners.add(l);
  return () => { listeners.delete(l); };
}

export function useThemeId(): string {
  return useSyncExternalStore((cb) => onThemeChange(() => cb()), getThemeId);
}

/** Dark or light, for the sidebar toggle: switching goes back to Trendscope Dark or Trendscope Light. */
export function useTheme(): [Theme, (t: Theme) => void] {
  const id = useThemeId();
  const mode = THEME_BY_ID.get(id)?.mode ?? "dark";
  const set = useCallback((t: Theme) => setThemeId(t === "light" ? "theme.light" : "theme.dark"), []);
  return [mode, set];
}
