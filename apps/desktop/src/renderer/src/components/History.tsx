import type { Row } from "@sid/validation";
import { useData } from "../lib/useData";
import { fmtNum, num } from "../lib/format";
import { LineChart } from "./charts/LineChart";

const pts = (rows: Row[], t: string, v: string): [number, number][] =>
  rows.flatMap((r) => {
    const time = Date.parse(String(r[t]));
    const val = num(r[v]);
    return Number.isFinite(time) && val !== null ? [[time, val] as [number, number]] : [];
  });

/** Score and audience history for one item (last 14 days of trend runs and snapshots). */
export function ItemHistory({ itemId, color, live }: { itemId: string; color: string; live: boolean }) {
  const q = useData<{ view: "item_history"; scores: Row[]; observations: Row[] }>({ view: "item_history", itemId });
  if (q.loading) return <div className="history"><p className="muted small">Loading history…</p></div>;
  if (q.error) return <div className="history"><p className="error small">{q.error}</p></div>;
  const scores = pts(q.data?.scores ?? [], "computed_at", "score");
  const audience = pts(q.data?.observations ?? [], "observed_at", live ? "live_viewers" : "views");
  return (
    <div className="history">
      <div>
        <div className="history-label">Trend score <span className="faint">({scores.length} runs)</span></div>
        <LineChart series={[{ label: "Score", color, points: scores }]} yMax={100} height={150} format={(v) => v.toFixed(0)}
          empty="Score history builds up hourly. Check back after a few more trend runs." />
      </div>
      <div>
        <div className="history-label">{live ? "Live viewers" : "Views"} <span className="faint">({audience.length} snapshots)</span></div>
        <LineChart series={[{ label: live ? "Viewers" : "Views", color: "var(--accent-2)", points: audience }]} height={150} format={(v) => fmtNum(v)}
          empty="Only one snapshot so far. More arrive with each collection." />
      </div>
    </div>
  );
}

/** Score and creator-count history for one topic (last 30 days). */
export function TopicHistory({ topicId, color }: { topicId: string; color: string }) {
  const q = useData<{ view: "topic_history"; rows: Row[] }>({ view: "topic_history", topicId });
  if (q.loading) return <div className="history"><p className="muted small">Loading history…</p></div>;
  if (q.error) return <div className="history"><p className="error small">{q.error}</p></div>;
  const rows = q.data?.rows ?? [];
  return (
    <div className="history">
      <div>
        <div className="history-label">Topic score <span className="faint">({rows.length} runs)</span></div>
        <LineChart series={[{ label: "Score", color, points: pts(rows, "observed_at", "score") }]} yMax={100} height={150} format={(v) => v.toFixed(0)} />
      </div>
      <div>
        <div className="history-label">Creators using it</div>
        <LineChart series={[{ label: "Creators", color: "var(--accent-2)", points: pts(rows, "observed_at", "source_count") }]} height={150} format={(v) => v.toFixed(0)} />
      </div>
    </div>
  );
}
