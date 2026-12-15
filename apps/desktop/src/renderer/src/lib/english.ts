import { useSyncExternalStore } from "react";
import { englishVerdict, isEnglishCode, isUnknownLanguageCode, tagLooksEnglish } from "@sid/shared";
import type { Row } from "@sid/validation";

/**
 * "English only" filter for Trending Now, Emerging Trends, Trending Videos, Trending Topics and Highlights
 * (Jackson, 2026-12-15). Two parts, both kept on this PC only:
 *  - englishOnly: hide items whose language or title reads as another language, and hashtags that do (on by default)
 *  - hidden: things hidden by hand with the "Hide" button, for the odd one the automatic check lets through
 * The rules are the same ones the cloud collectors use (packages/shared/src/language.ts).
 */
const KEY = "filter.language";
const MAX_HIDDEN = 2000;

interface State { englishOnly: boolean; hidden: string[] }

function read(): State {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<State>;
    return {
      englishOnly: raw.englishOnly !== false,
      hidden: Array.isArray(raw.hidden) ? raw.hidden.filter((x): x is string => typeof x === "string").slice(-MAX_HIDDEN) : [],
    };
  } catch {
    return { englishOnly: true, hidden: [] };
  }
}

let state: State = read();
let hiddenSet = new Set(state.hidden);
const listeners = new Set<() => void>();

function write(next: State): void {
  state = next;
  hiddenSet = new Set(next.hidden);
  try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* storage full: keep it for this session */ }
  for (const l of listeners) l();
}

const subscribe = (l: () => void) => { listeners.add(l); return () => listeners.delete(l); };

export function setEnglishOnly(on: boolean): void { write({ ...state, englishOnly: on }); }
export function hide(key: string): void { if (!hiddenSet.has(key)) write({ ...state, hidden: [...state.hidden, key].slice(-MAX_HIDDEN) }); }
export function unhideAll(): void { write({ ...state, hidden: [] }); }

export function useLanguageFilter(): State & { isHidden(key: string): boolean } {
  const s = useSyncExternalStore(subscribe, () => state);
  return { ...s, isHidden: (k) => hiddenSet.has(k) };
}

/** A trending item (video, Short, stream, clip): its language code if known, then its title. */
export function itemIsEnglish(r: Row): boolean {
  const lang = r["language"];
  if (typeof lang === "string" && !isUnknownLanguageCode(lang) && !isEnglishCode(lang)) return false;
  return englishVerdict(typeof r["title"] === "string" ? r["title"] : null) !== "foreign";
}

/** A topic (hashtag). */
export function topicIsEnglish(r: Row): boolean {
  const label = typeof r["label"] === "string" ? r["label"] : null;
  return tagLooksEnglish(label) && englishVerdict(label) !== "foreign";
}

/** A highlight: the video's title and the moment's label. */
export function highlightIsEnglish(r: Row): boolean {
  const title = typeof r["item_title"] === "string" ? r["item_title"] : null;
  const label = typeof r["label"] === "string" ? r["label"] : null;
  return englishVerdict(title) !== "foreign" && englishVerdict(label) !== "foreign";
}

export const itemKey = (r: Row) => `item:${String(r["item_id"])}`;
export const topicKey = (r: Row) => `topic:${String(r["topic_id"])}`;

/** Splits rows into what to show and how many were left out (by language, by hand). */
export function applyLanguageFilter(rows: Row[], opts: { englishOnly: boolean; isHidden(key: string): boolean }, isEnglish: (r: Row) => boolean, key: (r: Row) => string) {
  let foreign = 0, manual = 0;
  const shown: Row[] = [];
  for (const r of rows) {
    if (opts.isHidden(key(r))) { manual++; continue; }
    if (opts.englishOnly && !isEnglish(r)) { foreign++; continue; }
    shown.push(r);
  }
  return { shown, foreign, manual };
}
