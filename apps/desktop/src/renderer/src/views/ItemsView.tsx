import { useState } from "react";
import type { Row } from "@sid/validation";
import { useData } from "../lib/useData";
import { NA, fmtNum, fmtPct, fmtRate, num, PLATFORM_LABEL, TYPE_LABEL, timeAgo } from "../lib/format";
import { Chips, Confidence, StageBadge, Status, open } from "./common";

type Platform = "youtube" | "twitch";
type CT = "video" | "short" | "livestream" | "clip";
interface Props { stage?: "emerging"; types?: CT[]; showTypeFilter?: boolean }

export function ItemsView({ stage, types, showTypeFilter = true }: Props) {
  const [platform, setPlatform] = useState<Platform | "">("");
  const [type, setType] = useState<CT | "">("");
  const [genre, setGenre] = useState("");
  const [search, setSearch] = useState("");
  const genres = useData<{ view: "genres"; rows: Row[] }>({ view: "genres" });
  const q = useData<{ view: "items"; rows: Row[] }>({
    view: "items",
    limit: 200,
    ...(platform ? { platform } : {}),
    ...(type ? { contentTypes: [type] } : types ? { contentTypes: types } : {}),
    ...(stage ? { stage } : {}),
    ...(genre ? { genre } : {}),
    ...(search.trim() ? { search: search.trim() } : {}),
  });
  const rows = q.data?.rows ?? [];

  return (
    <div>
      <div className="filters">
        <Chips<Platform> value={platform} onChange={setPlatform} options={[["", "All platforms"], ["youtube", "YouTube"], ["twitch", "Twitch"]]} />
        {showTypeFilter && (
          <Chips<CT> value={type} onChange={setType} options={[["", "All types"], ["video", "Videos"], ["short", "Shorts"], ["livestream", "Live"], ["clip", "Clips"]]} />
        )}
        <select value={genre} onChange={(e) => setGenre(e.target.value)} title="Genres ordered by current popularity">
          <option value="">All genres</option>
          {(genres.data?.rows ?? []).map((g) => <option key={String(g["slug"])} value={String(g["slug"])}>{String(g["name"])}</option>)}
        </select>
        <input className="search" placeholder="Search titles" value={search} onChange={(e) => setSearch(e.target.value)} />
        <button className="btn" onClick={q.reload}>Refresh</button>
      </div>
      <Status loading={q.loading} error={q.error} empty={!q.loading && rows.length === 0} onRetry={q.reload} />
      <div className="list">{rows.map((r) => <ItemRow key={String(r["item_id"])} r={r} />)}</div>
      {rows.length > 0 && <p className="muted small">Scored {timeAgo(rows[0]!["computed_at"])}. Showing {rows.length} items, highest score first.</p>}
    </div>
  );
}

function ItemRow({ r }: { r: Row }) {
  const [openWhy, setOpenWhy] = useState(false);
  const live = r["content_type"] === "livestream";
  const c = (r["components"] ?? {}) as Record<string, unknown>;
  return (
    <div className="item">
      {typeof r["thumbnail_url"] === "string" ? <img className="thumb" src={r["thumbnail_url"]} alt="" loading="lazy" /> : <div className="thumb" />}
      <div className="item-main">
        <button className="title link" onClick={() => open(r["url"])}>{String(r["title"] ?? "(untitled)")}</button>
        <div className="meta muted">
          {PLATFORM_LABEL[String(r["platform_id"])]} · {TYPE_LABEL[String(r["content_type"])] ?? String(r["content_type"])}
          {r["creator_name"] ? <> · <button className="link muted" onClick={() => open(r["creator_url"])}>{String(r["creator_name"])}</button></> : null}
          {r["genre_name"] ? <> · {String(r["genre_name"])}</> : null}
        </div>
        <div className="metrics">
          {live ? <span>Viewers now: {fmtNum(r["live_viewers"])}</span> : <span>Views: {fmtNum(r["views"])}</span>}
          {!live && <span>Likes: {fmtNum(r["likes"])}</span>}
          {!live && <span>Comments: {fmtNum(r["comments"])}</span>}
          <span>Growth: {fmtRate(r["velocity"], live ? "viewers" : "views")}{c["basis"] === "lifetime" ? " (lifetime avg)" : ""}</span>
          {!live && <span>Engagement: {fmtPct(r["engagement_rate"])}</span>}
        </div>
        {openWhy && (
          <div className="why">
            <div>Velocity component: {fmtNum(c["velocity_component"])} {num(r["velocity_z"]) !== null ? `(z = ${num(r["velocity_z"])!.toFixed(2)} vs similar items)` : "(not enough comparable items)"}</div>
            <div>Size component: {fmtNum(c["size_component"])} (percentile among same platform and type)</div>
            <div>Engagement component: {c["engagement_component"] === null || c["engagement_component"] === undefined ? NA : fmtNum(c["engagement_component"])}</div>
            <div className="muted">Weights: velocity 60%, size 25%, engagement 15%; missing parts are left out. Snapshots in last 48 h: {fmtNum(c["observations_48h"])}.</div>
          </div>
        )}
      </div>
      <div className="item-side">
        <div className="score" title="Trend score 0 to 100">{fmtNum(r["score"])}</div>
        <StageBadge stage={r["stage"]} />
        <Confidence value={r["confidence"]} />
        <button className="link small" onClick={() => setOpenWhy((v) => !v)}>{openWhy ? "Hide" : "Why this score?"}</button>
      </div>
    </div>
  );
}
