import { useState } from "react";
import type { Row } from "@sid/validation";
import { Card, Empty, PlatformTag } from "../components/ui";
import { CountUp } from "../components/charts/base";
import { useData } from "../lib/useData";
import { platformColor } from "../lib/colors";
import { fmtNum, num, timeAgo, TYPE_LABEL } from "../lib/format";
import { Chips, Status, open } from "./common";
import { HideButton, LanguageFilter } from "../components/LanguageFilter";
import { applyLanguageFilter, highlightIsEnglish, itemKey, useLanguageFilter } from "../lib/english";

type HighlightsData = { view: "highlights"; rows: Row[] };

/** 75 → "1:15", 3725 → "1:02:05". */
export function clock(s: unknown): string {
  const t = Math.max(0, Math.floor(num(s) ?? 0));
  const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), sec = t % 60;
  return h ? `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}` : `${m}:${String(sec).padStart(2, "0")}`;
}

const SOURCE_HELP: Record<string, string> = {
  twitch_clips: "From the clips viewers made of this stream: moments clipped most, by clip views",
  youtube_comments: "From timestamps viewers quote in the top comments, weighted by comment likes",
};

/** "12.3K clip views" / "8 comments" for one highlight. */
export function evidence(h: Row): string {
  const mentions = num(h["mentions"]) ?? 0;
  if (h["source"] === "twitch_clips") return `${fmtNum(h["views"])} clip views${mentions > 1 ? ` · ${mentions} clips` : ""}`;
  return `${mentions} comment${mentions === 1 ? "" : "s"}`;
}

/** Timestamp chips; clicking opens the video or VOD at that moment. */
export function HighlightChips({ rows, max = 5 }: { rows: Row[]; max?: number }) {
  return (
    <div className="hl-chips">
      {[...rows].sort((a, b) => (num(a["rank"]) ?? 0) - (num(b["rank"]) ?? 0)).slice(0, max).map((h) => (
        <button key={String(h["id"])} className="hl-chip" onClick={() => open(h["url"])}
          title={`${String(h["label"] ?? "")}\n${evidence(h)}${h["estimated"] ? "\nTime estimated from when the clip was made" : ""}\n${SOURCE_HELP[String(h["source"])] ?? ""}`}>
          <span className="hl-time">{h["estimated"] ? "≈" : ""}{clock(h["start_s"])}</span>
          <span className="hl-label">{String(h["label"] ?? evidence(h))}</span>
        </button>
      ))}
    </div>
  );
}

/** A bar the length of the video with a marker per highlight (bigger = more popular). */
export function HighlightTimeline({ rows, durationS, color }: { rows: Row[]; durationS: number | null; color: string }) {
  const lastEnd = Math.max(...rows.map((h) => num(h["end_s"]) ?? num(h["start_s"]) ?? 0));
  const length = durationS && durationS > 0 ? durationS : lastEnd * 1.15 + 120; // live: leave room for the "live" label
  const top = Math.max(...rows.map((h) => num(h["score"]) ?? 0), 1);
  return (
    <div className="hl-timeline" aria-label="Where the highlights are in the video">
      {rows.map((h) => {
        const start = num(h["start_s"]) ?? 0;
        const size = 8 + 10 * Math.sqrt((num(h["score"]) ?? 0) / top);
        return (
          <button key={String(h["id"])} className="hl-mark" onClick={() => open(h["url"])} title={`${clock(start)} · ${String(h["label"] ?? "")}`}
            style={{ left: `${Math.min(100, (start / length) * 100)}%`, width: size, height: size, background: color, boxShadow: `0 0 10px ${color}` }} />
        );
      })}
      <span className="hl-end faint">{durationS ? clock(durationS) : "live"}</span>
    </div>
  );
}

/** Highlights: the most popular moments of trending and tracked streams and videos. */
export function HighlightsView() {
  const [platform, setPlatform] = useState<"youtube" | "twitch" | "">("");
  const [trackedOnly, setTrackedOnly] = useState(false);
  const q = useData<HighlightsData>({ view: "highlights", ...(platform ? { platform } : {}), ...(trackedOnly ? { trackedOnly } : {}) });
  const lf = useLanguageFilter();
  const { shown: rows, foreign, manual } = applyLanguageFilter(q.data?.rows ?? [], lf, highlightIsEnglish, itemKey);

  const byItem = new Map<string, Row[]>();
  for (const r of rows) {
    const k = String(r["item_id"]);
    byItem.set(k, [...(byItem.get(k) ?? []), r]);
  }
  const scored = [...byItem.values()].map((hs) => ({ hs, first: hs[0]!, best: Math.max(...hs.map((h) => num(h["score"]) ?? 0)) }));
  // Twitch scores are clip views and YouTube scores are comment weights, so compare each item to its platform's best.
  const top = new Map<string, number>();
  for (const s of scored) top.set(String(s.first["source"]), Math.max(top.get(String(s.first["source"])) ?? 0, s.best));
  const items = scored.sort((a, b) => b.best / (top.get(String(b.first["source"])) || 1) - a.best / (top.get(String(a.first["source"])) || 1));
  const tracked = items.filter((i) => i.first["tracked"] === true).length;

  return (
    <div className="bento">
      <Card span={12} i={0}>
        <div className="filters">
          <Chips<"youtube" | "twitch"> value={platform} onChange={setPlatform} options={[["", "All platforms"], ["youtube", "YouTube"], ["twitch", "Twitch"]]} />
          <label className="toggle-inline"><input type="checkbox" checked={trackedOnly} onChange={(e) => setTrackedOnly(e.target.checked)} /> Tracked accounts only</label>
          <LanguageFilter foreign={foreign} manual={manual} />
        </div>
        <p className="faint small" style={{ margin: "10px 0 0" }}>
          Twitch moments come from the clips viewers made; YouTube moments come from timestamps quoted in the top comments.
          Click a time to open the stream or video right there. YouTube's "Most replayed" graph isn't available through its API, so it isn't used.
        </p>
      </Card>

      {!q.data ? <div className="span-12"><Status loading={q.loading} error={q.error} empty={false} onRetry={q.reload} /></div> : (
        <>
          <Card span={4} i={1} title="Videos and streams with highlights">
            <div className="kpi"><div className="kpi-value"><CountUp value={items.length} format={(n) => Math.round(n).toLocaleString()} /></div></div>
          </Card>
          <Card span={4} i={2} title="Moments found">
            <div className="kpi"><div className="kpi-value"><CountUp value={rows.length} format={(n) => Math.round(n).toLocaleString()} /></div></div>
          </Card>
          <Card span={4} i={3} title="From accounts you track">
            <div className="kpi"><div className="kpi-value"><CountUp value={tracked} format={(n) => Math.round(n).toLocaleString()} /></div></div>
          </Card>

          {items.length === 0 ? (
            <Card span={12} i={4}><Empty height={160}>No highlights yet. They're found every 6 hours for top trending videos and live streams, and every 3 hours for accounts you track.</Empty></Card>
          ) : items.slice(0, 80).map(({ hs, first }, i) => (
            <Card key={String(first["item_id"])} span={6} i={4 + Math.min(i, 10)}
              title={<><PlatformTag id={first["platform_id"]} /> <button className="link" onClick={() => open(first["item_url"])}>{String(first["item_title"] ?? "(untitled)").slice(0, 80)}</button></>}
              right={<HideButton k={itemKey(first)} what="this video's highlights" />}
              sub={`${String(first["creator_name"] ?? "Unknown creator")} · ${TYPE_LABEL[String(first["content_type"])] ?? ""} · posted ${timeAgo(first["published_at"])} · checked ${timeAgo(first["computed_at"])}${first["tracked"] ? " · tracked" : ""}`}>
              <HighlightTimeline rows={hs} durationS={num(first["duration_s"])} color={platformColor(first["platform_id"])} />
              <HighlightChips rows={hs} />
            </Card>
          ))}
        </>
      )}
    </div>
  );
}
