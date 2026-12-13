import { useState } from "react";
import type { Row } from "@sid/validation";
import { useData } from "../lib/useData";
import { fmtNum, PLATFORM_LABEL, timeAgo } from "../lib/format";
import { Chips, Confidence, StageBadge, Status, open } from "./common";

type Platform = "youtube" | "twitch";

export function TopicsView() {
  const [platform, setPlatform] = useState<Platform | "">("");
  const q = useData<{ view: "topics"; rows: Row[] }>({ view: "topics", limit: 200, ...(platform ? { platform } : {}) });
  const rows = q.data?.rows ?? [];
  return (
    <div>
      <div className="filters">
        <Chips<Platform> value={platform} onChange={setPlatform} options={[["", "All platforms"], ["youtube", "YouTube"], ["twitch", "Twitch"]]} />
        <button className="btn" onClick={q.reload}>Refresh</button>
      </div>
      <p className="muted small">Topics are hashtags used by several creators on one platform. Matching the same topic across platforms arrives with AI insights.</p>
      <Status loading={q.loading} error={q.error} empty={!q.loading && rows.length === 0} onRetry={q.reload} />
      <table className="table">
        <thead><tr><th>Topic</th><th>Platform</th><th>Score</th><th>Stage</th><th>Creators</th><th>Items</th><th>Confidence</th></tr></thead>
        <tbody>
          {rows.map((r) => {
            const c = (r["components"] ?? {}) as Record<string, unknown>;
            return (
              <tr key={String(r["topic_id"])}>
                <td>{String(r["label"])}</td>
                <td>{PLATFORM_LABEL[String(r["platform_id"])] ?? "Not available"}</td>
                <td className="num">{fmtNum(r["score"])}</td>
                <td><StageBadge stage={r["stage"]} /></td>
                <td className="num">{fmtNum(r["source_count"])}</td>
                <td className="num">{fmtNum(c["items"])}</td>
                <td><Confidence value={r["confidence"]} /></td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function CreatorsView() {
  const [platform, setPlatform] = useState<Platform | "">("");
  const q = useData<{ view: "creators"; rows: Row[] }>({ view: "creators", limit: 200, ...(platform ? { platform } : {}) });
  const rows = q.data?.rows ?? [];
  return (
    <div>
      <div className="filters">
        <Chips<Platform> value={platform} onChange={setPlatform} options={[["", "All platforms"], ["youtube", "YouTube"], ["twitch", "Twitch"]]} />
        <button className="btn" onClick={q.reload}>Refresh</button>
      </div>
      <p className="muted small">Ranked by the average trend score of each creator's items in the latest run. Follower counts are not collected yet.</p>
      <Status loading={q.loading} error={q.error} empty={!q.loading && rows.length === 0} onRetry={q.reload} />
      <table className="table">
        <thead><tr><th>Creator</th><th>Platform</th><th>Avg score</th><th>Best</th><th>Trending items</th><th>Emerging / early</th></tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={`${String(r["creator_id"])}`}>
              <td><button className="link" onClick={() => open(r["creator_url"])}>{String(r["creator_name"] ?? "Not available")}</button></td>
              <td>{PLATFORM_LABEL[String(r["platform_id"])]}</td>
              <td className="num">{fmtNum(r["avg_score"])}</td>
              <td className="num">{fmtNum(r["best_score"])}</td>
              <td className="num">{fmtNum(r["items"])}</td>
              <td className="num">{fmtNum(r["emerging_items"])} / {fmtNum(r["early_items"])}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function GenresView({ onPick }: { onPick?(slug: string): void }) {
  const q = useData<{ view: "genres"; rows: Row[] }>({ view: "genres" });
  const rows = q.data?.rows ?? [];
  const max = Math.max(1, ...rows.map((r) => Number(r["popularity_score"]) || 0));
  return (
    <div>
      <p className="muted small">Genres are ordered by current popularity (sum of trend scores). Genres come from platform categories until AI classification is added.</p>
      <Status loading={q.loading} error={q.error} empty={!q.loading && rows.length === 0} onRetry={q.reload} />
      <div className="bars">
        {rows.map((r) => {
          const mix = (r["stage_mix"] ?? {}) as Record<string, number>;
          return (
            <button key={String(r["slug"])} className="bar-row" onClick={() => onPick?.(String(r["slug"]))}>
              <span className="bar-label">{String(r["name"])}</span>
              <span className="bar"><span style={{ width: `${(100 * (Number(r["popularity_score"]) || 0)) / max}%` }} /></span>
              <span className="muted small">{fmtNum(mix["items"])} items · {fmtNum(mix["emerging"])} emerging · {fmtNum(mix["early"])} early</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

const JOB_LABEL: Record<string, string> = { succeeded: "OK", partial: "Partly OK", failed: "Failed", running: "Running", skipped_paused: "Paused", skipped_budget: "Budget limit" };

export function StatusPanel() {
  const q = useData<{ view: "status"; jobs: Row[]; counts: Row[]; budget: Row[] }>({ view: "status" });
  if (!q.data) return <Status loading={q.loading} error={q.error} empty={false} onRetry={q.reload} />;
  const byPlatform = new Map<string, { items: number; new24: number; types: string[] }>();
  for (const c of q.data.counts) {
    const p = String(c["platform_id"]);
    const e = byPlatform.get(p) ?? { items: 0, new24: 0, types: [] };
    e.items += Number(c["items"]) || 0;
    e.new24 += Number(c["new_24h"]) || 0;
    e.types.push(`${fmtNum(c["items"])} ${String(c["content_type"])}`);
    byPlatform.set(p, e);
  }
  return (
    <div className="grid">
      {[...byPlatform.entries()].map(([p, e]) => (
        <div className="card" key={p}>
          <div className="card-title">{PLATFORM_LABEL[p] ?? p}</div>
          <div className="big">{fmtNum(e.items)}</div>
          <div className="muted small">items tracked · {fmtNum(e.new24)} new in 24 h</div>
          <div className="muted small">{e.types.join(" · ")}</div>
        </div>
      ))}
      <div className="card">
        <div className="card-title">Collections</div>
        {q.data.jobs.map((j) => (
          <div key={String(j["job"])} className="small">
            <span className={`dot ${String(j["status"])}`} /> {String(j["job"])}: {JOB_LABEL[String(j["status"])] ?? String(j["status"])}, {timeAgo(j["started_at"])}
            {j["error"] ? <div className="muted">{String(j["error"])}</div> : null}
          </div>
        ))}
      </div>
      <div className="card">
        <div className="card-title">Budget this month</div>
        {q.data.budget.map((b) => (
          <div key={String(b["scope"])} className="small">
            {String(b["scope"])}: ${Number(b["spent_usd"] ?? 0).toFixed(2)} of ${Number(b["monthly_cap_usd"] ?? 0).toFixed(2)}
          </div>
        ))}
      </div>
    </div>
  );
}
