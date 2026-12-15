import { ExportButton, ITEM_COLUMNS } from "../components/Export";
import { useState, type ReactNode } from "react";
import type { Row } from "@sid/validation";
import { useData } from "../lib/useData";
import { NA, fmtNum, fmtPct, fmtRate, num, PLATFORM_LABEL, TYPE_LABEL, timeAgo } from "../lib/format";
import { platformColor, typeColor } from "../lib/colors";
import { groupBy, isRising } from "../lib/derive";
import { Card, Dot, Empty, Legend, PlatformTag } from "../components/ui";
import { BarList, BubbleScatter, Donut, Histogram, ScoreRing } from "../components/charts/Charts";
import { Chips, Confidence, StageBadge, Status, open } from "./common";
import { Star } from "../lib/saved";
import { ItemHistory } from "../components/History";
import { HideButton, LanguageFilter } from "../components/LanguageFilter";
import { applyLanguageFilter, itemIsEnglish, itemKey, useLanguageFilter } from "../lib/english";

type Platform = "youtube" | "twitch";
type CT = "video" | "short" | "livestream" | "clip";
type Items = { view: "items"; rows: Row[] };

/** Twitch thumbnails are URL templates with {width}x{height}; fill them in. */
export function thumb(r: Row): string | null {
  const u = r["thumbnail_url"];
  if (typeof u !== "string" || !u) return null;
  return u.replace("{width}", "320").replace("{height}", "180").replace("%{width}", "320").replace("%{height}", "180");
}

function useFilters() {
  const [platform, setPlatform] = useState<Platform | "">("");
  const [type, setType] = useState<CT | "">("");
  const [genre, setGenre] = useState("");
  const [search, setSearch] = useState("");
  return { platform, setPlatform, type, setType, genre, setGenre, search, setSearch };
}

function Filters({ f, showType = true, lang, right }: { f: ReturnType<typeof useFilters>; showType?: boolean; lang?: ReactNode; right?: ReactNode }) {
  const genres = useData<{ view: "genres"; rows: Row[] }>({ view: "genres" });
  return (
    <div className="filters">
      <Chips<Platform> value={f.platform} onChange={f.setPlatform} options={[["", "All platforms"], ["youtube", "YouTube"], ["twitch", "Twitch"]]} />
      {showType && <Chips<CT> value={f.type} onChange={f.setType} options={[["", "All types"], ["video", "Videos"], ["short", "Shorts"], ["livestream", "Live"], ["clip", "Clips"]]} />}
      <select value={f.genre} onChange={(e) => f.setGenre(e.target.value)} title="Genres ordered by current popularity">
        <option value="">All genres</option>
        {(genres.data?.rows ?? []).map((g) => <option key={String(g["slug"])} value={String(g["slug"])}>{String(g["name"])}</option>)}
      </select>
      <input className="search" placeholder="Search titles" value={f.search} onChange={(e) => f.setSearch(e.target.value)} />
      {lang}
      {right}
    </div>
  );
}

function useItems(f: ReturnType<typeof useFilters>, extra: { stage?: "emerging"; types?: CT[] }, limit = 200) {
  return useData<Items>({
    view: "items",
    limit,
    ...(f.platform ? { platform: f.platform } : {}),
    ...(f.type ? { contentTypes: [f.type] } : extra.types ? { contentTypes: extra.types } : {}),
    ...(extra.stage ? { stage: extra.stage } : {}),
    ...(f.genre ? { genre: f.genre } : {}),
    ...(f.search.trim() ? { search: f.search.trim() } : {}),
  });
}

/** Applies the English-only filter and hand-hidden items to a Discover list (Trending Now, Emerging, Videos). */
function useEnglishRows(raw: Row[]) {
  const lf = useLanguageFilter();
  const r = applyLanguageFilter(raw, lf, itemIsEnglish, itemKey);
  return { ...r, control: <LanguageFilter foreign={r.foreign} manual={r.manual} />, allHidden: raw.length > 0 && r.shown.length === 0 };
}

/** Shown when every row of a list was filtered out, so the page doesn't look broken. */
function AllHidden() {
  return <Empty>Everything in this view is hidden by the English only filter or by you. Untick English only, or press Show again, to see it.</Empty>;
}

/* ------------------------------------------------------------------ shared ranked list */
export function ItemList({ rows, max = 200, hideable = false }: { rows: Row[]; max?: number; hideable?: boolean }) {
  const maxVel = Math.max(1, ...rows.map((r) => num(r["velocity"]) ?? 0));
  return (
    <div className="list">
      {rows.slice(0, max).map((r, i) => <ItemRow key={String(r["item_id"])} r={r} rank={i + 1} maxVel={maxVel} hideable={hideable} />)}
    </div>
  );
}

function ItemRow({ r, rank, maxVel, hideable }: { r: Row; rank: number; maxVel: number; hideable: boolean }) {
  const [openWhy, setOpenWhy] = useState(false);
  const [openHist, setOpenHist] = useState(false);
  const live = r["content_type"] === "livestream";
  const c = (r["components"] ?? {}) as Record<string, unknown>;
  const t = thumb(r);
  const vel = num(r["velocity"]);
  return (
    <div className="item" style={{ ["--i" as string]: rank }}>
      <div className="rank">{rank}</div>
      {t ? <img className="thumb" src={t} alt="" loading="lazy" /> : <div className="thumb" />}
      <div className="item-main">
        <button className="title link" onClick={() => open(r["url"])} title={String(r["title"] ?? "")}>{String(r["title"] ?? "(untitled)")}</button>
        <div className="meta">
          <PlatformTag id={r["platform_id"]} />
          <span className="badge" style={{ color: typeColor(r["content_type"]) }}>{TYPE_LABEL[String(r["content_type"])] ?? String(r["content_type"])}</span>
          {r["creator_name"] ? <button className="link muted small" onClick={() => open(r["creator_url"])}>{String(r["creator_name"])}</button> : null}
          {r["genre_name"] ? <span className="faint small">· {String(r["genre_name"])}</span> : null}
        </div>
        <div className="metrics">
          {live ? <span>Viewers now <b>{fmtNum(r["live_viewers"])}</b></span> : <span>Views <b>{fmtNum(r["views"])}</b></span>}
          {!live && num(r["likes"]) !== null && <span>Likes <b>{fmtNum(r["likes"])}</b></span>}
          {!live && num(r["comments"]) !== null && <span>Comments <b>{fmtNum(r["comments"])}</b></span>}
          {!live && num(r["engagement_rate"]) !== null && <span>Engagement <b>{fmtPct(r["engagement_rate"])}</b></span>}
        </div>
        {openWhy && (
          <div className="why">
            <div>Velocity component: {fmtNum(c["velocity_component"])} {num(r["velocity_z"]) !== null ? `(z = ${num(r["velocity_z"])!.toFixed(2)} vs similar items)` : "(not enough comparable items)"}</div>
            <div>Size component: {fmtNum(c["size_component"])} (percentile among same platform and type)</div>
            <div>Engagement component: {c["engagement_component"] === null || c["engagement_component"] === undefined ? NA : fmtNum(c["engagement_component"])}</div>
            <div className="faint">Weights: velocity 60%, size 25%, engagement 15%; missing parts are left out. Snapshots in last 48 h: {fmtNum(c["observations_48h"])}.</div>
          </div>
        )}
      </div>
      <div className="item-side">
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <div style={{ width: 84 }}>
            <div className="faint tiny" style={{ textAlign: "right", marginBottom: 4 }}>{vel === null ? "Growth n/a" : fmtRate(vel, live ? "viewers" : "views").replace(" views/h", "/h").replace(" viewers/h", "/h")}{c["basis"] === "lifetime" ? "*" : ""}</div>
            <div className="track" style={{ height: 5 }}><span style={{ width: `${(100 * Math.max(0, vel ?? 0)) / maxVel}%`, background: platformColor(r["platform_id"]) }} /></div>
          </div>
          <ScoreRing score={num(r["score"])} size={44} color={platformColor(r["platform_id"])} />
          <Star type="item" id={r["item_id"]} />
          {hideable && <HideButton k={itemKey(r)} what="this item" />}
        </div>
        <div style={{ display: "flex", gap: 6, alignItems: "center" }}><StageBadge stage={r["stage"]} /></div>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <Confidence value={r["confidence"]} />
          <button className="link tiny" style={{ color: "var(--accent)" }} onClick={() => setOpenWhy((v) => !v)}>{openWhy ? "Hide" : "Why?"}</button>
          <button className="link tiny" style={{ color: "var(--accent)" }} onClick={() => setOpenHist((v) => !v)}>{openHist ? "Hide trend" : "Trend"}</button>
        </div>
      </div>
      {openHist && <div className="item-wide"><ItemHistory itemId={String(r["item_id"])} color={platformColor(r["platform_id"])} live={live} /></div>}
    </div>
  );
}

/* ------------------------------------------------------------------ Trending Now */
export function TrendingNowView() {
  const f = useFilters();
  const q = useItems(f, {});
  const en = useEnglishRows(q.data?.rows ?? []);
  const rows = en.shown;
  const byType = [...groupBy(rows, (r) => String(r["content_type"])).entries()].map(([t, rs]) => ({ label: TYPE_LABEL[t] ?? t, value: rs.length, color: typeColor(t) }));
  const leaders = [...rows].filter((r) => (num(r["velocity"]) ?? 0) > 0).sort((a, b) => (num(b["velocity"]) ?? 0) - (num(a["velocity"]) ?? 0)).slice(0, 8);
  return (
    <div>
      <Filters f={f} lang={en.control} right={<ExportButton name="trending-now" rows={rows} columns={ITEM_COLUMNS} />} />
      <Status loading={q.loading} error={q.error} empty={!q.loading && rows.length === 0 && !en.allHidden} onRetry={q.reload} />
      {en.allHidden && <AllHidden />}
      {rows.length > 0 && (
        <div className="bento" style={{ marginBottom: 14 }}>
          <Card span={5} i={0} title="Velocity leaders" icon="bolt" sub="Fastest-growing items in this view, per hour">
            <BarList format={(v) => `${fmtNum(v)}/h`} rows={leaders.map((r) => ({ key: String(r["item_id"]), value: num(r["velocity"]) ?? 0, color: platformColor(r["platform_id"]), onClick: () => open(r["url"]),
              label: <span style={{ display: "inline-flex", gap: 7, alignItems: "center" }}><Dot color={platformColor(r["platform_id"])} />{String(r["title"] ?? "")}</span> }))} />
          </Card>
          <Card span={4} i={1} title="Score spread" icon="platforms" sub="Trend scores in this view">
            <Histogram values={rows.map((r) => num(r["score"]) ?? 0)} bins={20} max={100} height={150} color="var(--accent-2)" label={(lo, hi) => `Score ${lo.toFixed(0)}–${hi.toFixed(0)}`} />
          </Card>
          <Card span={3} i={2} title="Format mix" icon="layers">
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 10 }}>
              <Donut slices={byType} size={130} thickness={14} center={<div><div style={{ fontSize: 18, fontWeight: 700 }}>{rows.length}</div><div className="faint tiny">items</div></div>} />
              <Legend items={byType.map((x) => ({ label: x.label, color: x.color }))} />
            </div>
          </Card>
        </div>
      )}
      <ItemList rows={rows} hideable />
      {rows.length > 0 && <p className="faint tiny">Scored {timeAgo(rows[0]!["computed_at"])}. Showing {rows.length} items, highest score first. * growth estimated from lifetime average.</p>}
    </div>
  );
}

/* ------------------------------------------------------------------ Emerging */
export function EmergingView() {
  const f = useFilters();
  const all = useItems(f, {}, 500);
  const en = useEnglishRows(all.data?.rows ?? []);
  const rows = en.shown;
  const rising = rows.filter(isRising);
  const points = rows
    .filter((r) => (num(r["live_viewers"]) ?? num(r["views"])) !== null)
    .map((r) => {
      const size = num(r["content_type"] === "livestream" ? r["live_viewers"] : r["views"]) ?? 1;
      const vel = Math.max(0, num(r["velocity"]) ?? 0);
      const hot = isRising(r);
      return {
        id: String(r["item_id"]), x: Math.max(1, size), y: num(r["score"]) ?? 0, r: hot ? 5 + Math.min(14, Math.sqrt(vel) / 8) : 3,
        color: hot ? platformColor(r["platform_id"]) : "var(--text-3)", onClick: () => open(r["url"]),
        label: <><b>{String(r["title"] ?? "")}</b>{PLATFORM_LABEL[String(r["platform_id"])]} · score {fmtNum(r["score"])} · {fmtNum(size)} {r["content_type"] === "livestream" ? "viewers" : "views"} · {fmtNum(vel)}/h</>,
      };
    });
  return (
    <div>
      <Filters f={f} lang={en.control} right={<ExportButton name="emerging-trends" rows={rising} columns={ITEM_COLUMNS} />} />
      <Status loading={all.loading} error={all.error} empty={!all.loading && rows.length === 0 && !en.allHidden} onRetry={all.reload} />
      {en.allHidden && <AllHidden />}
      {rows.length > 0 && (
        <Card i={0} title="Breakout map" icon="emerging" sub="Every item by audience size (left to right) and trend score (bottom to top). Coloured, larger bubbles are emerging or early-stage; size shows growth speed. Click a bubble to open it."
          right={<Legend items={[{ label: "Rising", color: "var(--accent)" }, { label: "Other", color: "var(--text-3)" }]} />} style={{ marginBottom: 14 }}>
          <BubbleScatter points={points} height={360} xLabel="Audience size (views or live viewers, log scale)" yLabel="Trend score" yMax={100} />
        </Card>
      )}
      <div className="section-title">Rising items ({rising.length})</div>
      {rising.length === 0 && !all.loading ? <Empty>Nothing is emerging right now. Stages appear once items have a few snapshots, so check back after the next runs.</Empty> : <ItemList rows={rising} hideable />}
    </div>
  );
}

/* ------------------------------------------------------------------ Trending videos (card grid) */
export function VideosView() {
  const f = useFilters();
  const q = useItems(f, { types: ["video", "short", "clip"] });
  const en = useEnglishRows(q.data?.rows ?? []);
  const rows = en.shown;
  return (
    <div>
      <Filters f={f} lang={en.control} right={<ExportButton name="trending-videos" rows={rows} columns={ITEM_COLUMNS} />} />
      <Status loading={q.loading} error={q.error} empty={!q.loading && rows.length === 0 && !en.allHidden} onRetry={q.reload} />
      {en.allHidden && <AllHidden />}
      <div className="vgrid">
        {rows.map((r, i) => {
          const t = thumb(r);
          return (
            <div key={String(r["item_id"])} className="vcard" style={{ ["--i" as string]: i }}>
              <button className="vthumb" onClick={() => open(r["url"])} style={{ padding: 0 }}>
                {t ? <img src={t} alt="" loading="lazy" /> : null}
                <span className="tag"><PlatformTag id={r["platform_id"]} /></span>
                <span className="sc">{fmtNum(r["score"])}</span>
              </button>
              <span className="vstar"><Star type="item" id={r["item_id"]} /></span>
              <span className="vhide"><HideButton k={itemKey(r)} what="this video" /></span>
              <div className="vbody">
                <button className="title link" onClick={() => open(r["url"])} title={String(r["title"] ?? "")}>{String(r["title"] ?? "(untitled)")}</button>
                <div className="meta"><span className="muted">{String(r["creator_name"] ?? "")}</span><span className="badge" style={{ color: typeColor(r["content_type"]) }}>{TYPE_LABEL[String(r["content_type"])] ?? ""}</span></div>
                <div className="metrics" style={{ marginTop: 2 }}>
                  <span>Views <b>{fmtNum(r["views"])}</b></span>
                  <span>Growth <b>{num(r["velocity"]) === null ? "n/a" : `${fmtNum(r["velocity"])}/h`}</b></span>
                </div>
                <div className="track" style={{ height: 4 }}><span style={{ width: `${Math.max(0, Math.min(100, num(r["score"]) ?? 0))}%`, background: `linear-gradient(90deg, ${platformColor(r["platform_id"])}, var(--accent))`, ["--i" as string]: i % 12 }} /></div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ Search */
export function SearchView() {
  const [search, setSearch] = useState("");
  const q = useData<Items>({ view: "items", limit: 100, ...(search.trim() ? { search: search.trim() } : {}) });
  const rows = search.trim() ? q.data?.rows ?? [] : [];
  return (
    <div>
      <Card i={0} style={{ marginBottom: 14 }}>
        <input autoFocus placeholder="Search every collected title…" value={search} onChange={(e) => setSearch(e.target.value)} style={{ width: "100%", height: 46, fontSize: 15, borderRadius: 12 }} />
        <div className="faint tiny" style={{ marginTop: 8, display: "flex", justifyContent: "space-between", alignItems: "center" }}>Searches titles across all platforms. Tip: press Ctrl+K from anywhere.<ExportButton name={`search-${search.trim()}`} rows={rows} columns={ITEM_COLUMNS} /></div>
      </Card>
      {search.trim() && <Status loading={q.loading} error={q.error} empty={!q.loading && rows.length === 0} onRetry={q.reload} />}
      <ItemList rows={rows} />
    </div>
  );
}
