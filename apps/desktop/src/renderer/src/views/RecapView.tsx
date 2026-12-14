import type { Row } from "@sid/validation";
import { useData } from "../lib/useData";
import { fmtNum, num, PLATFORM_LABEL } from "../lib/format";
import { platformColor, seriesColor } from "../lib/colors";
import { groupBy, isRising, refTime } from "../lib/derive";
import { Card, Dot, Empty, Legend } from "../components/ui";
import { CountUp } from "../components/charts/base";
import { BarList, Donut, StreamGraph, type Series } from "../components/charts/Charts";
import { ExportButton, ITEM_COLUMNS } from "../components/Export";
import { ItemList } from "./ItemsView";
import { Status, open } from "./common";

type Items = { view: "items"; rows: Row[] };
type Topics = { view: "topics"; rows: Row[] };

const DAY = 86400_000;
const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** Items in the current top 500 that were first seen in the 7 days before `ref`, plus per-day / per-platform counts. Pure, for tests. */
export function weekly(rows: Row[], ref: number) {
  const start = ref - 7 * DAY;
  const week = rows.filter((r) => {
    const t = typeof r["first_seen_at"] === "string" ? Date.parse(r["first_seen_at"]) : NaN;
    return Number.isFinite(t) && t > start && t <= ref;
  });
  const byPlatform = new Map<string, number[]>();
  for (const r of week) {
    const t = Date.parse(String(r["first_seen_at"]));
    const day = Math.min(6, Math.floor((t - start) / DAY));
    const p = String(r["platform_id"]);
    const arr = byPlatform.get(p) ?? Array.from({ length: 7 }, () => 0);
    arr[day]! += 1;
    byPlatform.set(p, arr);
  }
  const ticks = Array.from({ length: 7 }, (_, i) => DOW[new Date(start + (i + 0.5) * DAY).getDay()]!);
  const growers = [...week].filter((r) => (num(r["velocity"]) ?? 0) > 0).sort((a, b) => (num(b["velocity"]) ?? 0) - (num(a["velocity"]) ?? 0));
  const best = [...week].sort((a, b) => (num(b["score"]) ?? 0) - (num(a["score"]) ?? 0));
  return { week, byPlatform, ticks, growers, best, rising: week.filter(isRising).length };
}

export function RecapView() {
  const items = useData<Items>({ view: "items", limit: 500 });
  const topics = useData<Topics>({ view: "topics", limit: 200 });
  if (!items.data) return <Status loading={items.loading} error={items.error} empty={false} onRetry={items.reload} />;

  const rows = items.data.rows;
  const w = weekly(rows, refTime(rows));
  if (w.week.length === 0) return <Empty height={240}>Nothing in the current top trends was first seen this week yet. The recap fills in as collections run.</Empty>;

  const series: Series[] = [...w.byPlatform.entries()].map(([p, values]) => ({ key: p, label: PLATFORM_LABEL[p] ?? p, color: platformColor(p), values }));
  const genres = [...groupBy(w.week.filter((r) => r["genre_name"]), (r) => String(r["genre_name"])).entries()]
    .map(([g, rs]) => ({ g, n: rs.length })).sort((a, b) => b.n - a.n);
  const slices = [
    ...genres.slice(0, 6).map((x, i) => ({ label: x.g, value: x.n, color: seriesColor(i) })),
    ...(genres.length > 6 ? [{ label: "Other genres", value: genres.slice(6).reduce((s, x) => s + x.n, 0), color: "var(--border-strong)" }] : []),
  ];
  const hotTopics = (topics.data?.rows ?? []).filter(isRising).slice(0, 8);
  const topPlatform = [...w.byPlatform.entries()].map(([p, v]) => ({ p, n: v.reduce((a, b) => a + b, 0) })).sort((a, b) => b.n - a.n)[0];
  const topGrower = w.growers[0];

  return (
    <div>
      <div className="kpis" style={{ gridTemplateColumns: "repeat(4, minmax(0, 1fr))" }}>
        <Card i={0} title="New this week" icon="clock">
          <div className="kpi"><div className="kpi-value"><CountUp value={w.week.length} format={(n) => Math.round(n).toLocaleString()} /></div>
            <div className="kpi-foot"><span className="faint small">of the current top {rows.length} trends</span></div></div>
        </Card>
        <Card i={1} title="Still rising" icon="emerging">
          <div className="kpi"><div className="kpi-value"><CountUp value={w.rising} format={(n) => Math.round(n).toLocaleString()} /></div>
            <div className="kpi-foot"><span className="faint small">emerging or early-stage</span></div></div>
        </Card>
        <Card i={2} title="Busiest platform" icon="platforms">
          <div className="kpi"><div className="kpi-value" style={{ color: topPlatform ? platformColor(topPlatform.p) : undefined }}>{topPlatform ? PLATFORM_LABEL[topPlatform.p] ?? topPlatform.p : "Not available"}</div>
            <div className="kpi-foot"><span className="faint small">{topPlatform ? `${topPlatform.n} new top items` : ""}</span></div></div>
        </Card>
        <Card i={3} title="Fastest grower" icon="bolt">
          <div className="kpi"><div className="kpi-value">{topGrower ? <><CountUp value={num(topGrower["velocity"]) ?? 0} format={fmtNum} /><span className="unit">/h</span></> : <span className="muted">Not available</span>}</div>
            <div className="kpi-foot">{topGrower && <button className="link faint small" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} onClick={() => open(topGrower["url"])}>{String(topGrower["title"] ?? "")}</button>}</div></div>
        </Card>
      </div>

      <div className="bento" style={{ marginTop: 14 }}>
        <Card span={8} i={4} title="New top trends per day" icon="trending-now" sub="When this week's top items were first seen, by platform"
          right={<Legend items={series.map((s) => ({ label: s.label, color: s.color }))} />}>
          <StreamGraph series={series} ticks={w.ticks} height={260} />
        </Card>
        <Card span={4} i={5} title="Genres this week" icon="genres" sub="Share of this week's new top items">
          {slices.length === 0 ? <Empty height={200}>No genres yet</Empty> : (
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 12 }}>
              <Donut slices={slices} size={170} thickness={16} center={<div><div style={{ fontSize: 20, fontWeight: 700 }}>{w.week.length}</div><div className="faint tiny">items</div></div>} />
              <Legend items={slices.map((s) => ({ label: s.label, color: s.color }))} />
            </div>
          )}
        </Card>
        <Card span={7} i={6} title="What grew most" icon="bolt" sub="This week's new items, fastest growth per hour">
          <BarList format={(v) => `${fmtNum(v)}/h`} rows={w.growers.slice(0, 10).map((r) => ({
            key: String(r["item_id"]), value: num(r["velocity"]) ?? 0, color: platformColor(r["platform_id"]), onClick: () => open(r["url"]),
            label: <span style={{ display: "inline-flex", gap: 7, alignItems: "center" }}><Dot color={platformColor(r["platform_id"])} />{String(r["title"] ?? "")}</span>,
          }))} />
        </Card>
        <Card span={5} i={7} title="Rising topics" icon="topics" sub="Hashtags that are emerging or early-stage right now">
          {hotTopics.length === 0 ? <Empty height={160}>No rising topics right now</Empty> : (
            <BarList format={(v) => fmtNum(v)} rows={hotTopics.map((t) => ({ key: String(t["topic_id"]), value: num(t["score"]) ?? 0, color: platformColor(t["platform_id"]), label: String(t["label"]) }))} />
          )}
        </Card>
      </div>

      <div className="section-title" style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <span>Best new items this week</span>
        <ExportButton name="weekly-recap" rows={w.best} columns={ITEM_COLUMNS} />
      </div>
      <ItemList rows={w.best} max={10} />
      <p className="faint tiny">Built from the current top {rows.length} trending items. A Windows pop-up points here every Monday (Settings › Pop-ups).</p>
    </div>
  );
}
