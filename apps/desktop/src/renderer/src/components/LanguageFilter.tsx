import { hide, setEnglishOnly, unhideAll, useLanguageFilter } from "../lib/english";

/** "English only" switch plus counts of what's hidden, for the filter bar of the Discover lists. */
export function LanguageFilter({ foreign, manual }: { foreign: number; manual: number }) {
  const f = useLanguageFilter();
  return (
    <span className="lang-filter">
      <label className="toggle-inline" title="Hides videos, streams, hashtags and highlights whose language or title isn't English. Remembered on this PC.">
        <input type="checkbox" checked={f.englishOnly} onChange={(e) => setEnglishOnly(e.target.checked)} /> English only
      </label>
      {f.englishOnly && foreign > 0 && <span className="faint tiny">{foreign} non-English hidden</span>}
      {manual > 0 && <button className="link tiny" style={{ color: "var(--accent)" }} onClick={unhideAll} title="Show everything you hid with the Hide button again (on every page)">{manual} hidden by you · Show again</button>}
    </span>
  );
}

/** Small "Hide" button: hides one video, stream or hashtag from the Discover lists on this PC. */
export function HideButton({ k, what = "this" }: { k: string; what?: string }) {
  return (
    <button className="hide-btn" onClick={(e) => { e.stopPropagation(); hide(k); }} title={`Hide ${what} (for example if it isn't in English). Undo with "Show again" in the filter bar.`} aria-label={`Hide ${what}`}>
      ✕
    </button>
  );
}
