import type { Row } from "@sid/validation";
import { useData } from "../lib/useData";
import { fmtNum, num, PLATFORM_LABEL, TYPE_LABEL, timeAgo } from "../lib/format";
import { platformColor, seriesColor } from "../lib/colors";
import { avg, groupBy, isRising, refTime, scores, timeline } from "../lib/derive";
import { Card, Delta, Dot, Empty, Legend, PlatformTag } from "../components/ui";
import { CountUp } from "../components/charts/base";
import { BarList, Donut, Gauge, Histogram, RadialBars, ScoreRing, Sparkline, StreamGraph, type Series } from "../components/charts/Charts";
import { Status, open } from "./common";
import { SinceLastVisit } from "../components/SinceLastVisit";
import { DiscordStrip } from "./CommunityViews";
import { Paused } from "../lib/downtime";

type Items = { view: "items"; rows: Row[] };
type Genres = { view: "genres"; rows: Row[] };
type StatusData = { view: "status"; jobs: Row[]; counts: Row[]; budget: Row[]; flags: Row[] };

const ringColor = (p: string, t: string) => (p === "youtube" && t === "short" ? "var(--p-tiktok)" : t === "clip" ? "var(--warn)" : platformColor(p));

const JOB_LABEL: Record<string, string> = { succeeded: "Healthy", partial: "Partly OK", failed: "Failed", running: "Running", skipped_paused: "Paused", skipped_budget: "Budget limit" };

export function Overview({ go, unread = 0 }: { go(section: string): void; unread?: number }) {
  const items = useData<Items>({ view: "items", limit: 500 });
  const status = useData<StatusData>({ view: "status" });
  const genres = useData<Genres>({ view: "genres" });

  if (!items.data || !status.data) {
    return <Status loading={items.loading || status.loading} error={items.error ?? status.error} empty={false} onRetry={() => { items.reload(); status.reload(); }} />;
  }

  const rows = items.data.rows;
  const ref = refTime(rows);
  const counts = status.data.counts;
  const tracked = counts.reduce((s, c) => s + (num(c["items"]) ?? 0), 0);
  const new24 = counts.reduce((s, c) => s + (num(c["new_24h"]) ?? 0), 0);
  const rising = rows.filter(isRising);
  const velocities = rows.map((r) => num(r["velocity"])).filter((v): v is number => v !== null && v > 0).sort((a, b) => b - a);
  const topVel = velocities[0] ?? null;
  const total = status.data.budget.find((b) => b["scope"] === "total");
  // The viewer can't see the budget (owner only), so there is no total row: show "Not available", never a made-up $0.
  const spent = num(total?.["spent_usd"]) ?? 0;
  const cap = num(total?.["monthly_cap_usd"]) ?? 20;
  const hasBudget = total !== undefined;

  // Content flow: items by publish / go-live time, 6-hour bins over the last 7 days.
  const tl = timeline(rows, ref, 28, 6);
  const platforms = [...tl.byPlatform.keys()];
  const series: Series[] = platforms.map((p) => ({ key: p, label: PLATFORM_LABEL[p] ?? p, color: platformColor(p), values: tl.byPlatform.get(p)! }));
  const flowTotal = tl.ticks.map((_, i) => series.reduce((s, x) => s + (x.values[i] ?? 0), 0));

  // Momentum: average score of the top 25 items in each platform + format.
  const groups = [...groupBy(rows, (r) => `${String(r["platform_id"])}:${String(r["content_type"])}`).entries()]
    .map(([k, rs]) => {
      const [p, t] = k.split(":") as [string, string];
      const top = scores(rs).sort((a, b) => b - a).slice(0, 25);
      return { k, p, t, value: avg(top), n: rs.length, rising: rs.filter(isRising).length };
    })
    .sort((a, b) => b.value - a.value)
    .slice(0, 5);

  const typeCounts = [...groupBy(counts, (c) => String(c["content_type"])).entries()].map(([t, cs]) => ({ t, n: cs.reduce((s, c) => s + (num(c["new_24h"]) ?? 0), 0) }));
  const topRising = [...rising].sort((a, b) => (num(b["score"]) ?? 0) - (num(a["score"]) ?? 0)).slice(0, 6);
  const maxVel = Math.max(1, ...topRising.map((r) => num(r["velocity"]) ?? 0));

  const g = genres.data?.rows ?? [];
  const gTop = g.slice(0, 6);
  const gRest = g.slice(6).reduce((s, r) => s + (num(r["popularity_score"]) ?? 0), 0);
  const slices = [
    ...gTop.map((r, i) => ({ label: String(r["name"]), value: Math.round(num(r["popularity_score"]) ?? 0), color: seriesColor(i) })),
    ...(gRest > 0 ? [{ label: "Other genres", value: Math.round(gRest), color: "var(--border-strong)" }] : []),
  ].filter((s) => s.value > 0);
  const gTotal = slices.reduce((s, x) => s + x.value, 0);

  const creators = [...groupBy(rows.filter((r) => r["creator_name"]), (r) => `${String(r["platform_id"])}:${String(r["creator_name"])}`).entries()]
    .map(([k, rs]) => ({ k, name: String(rs[0]!["creator_name"]), p: rs[0]!["platform_id"], score: Math.max(...scores(rs)), n: rs.length, url: rs[0]!["creator_url"] }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 7);

  const flags = status.data.flags ?? [];
  const serious = flags.filter((f) => f["severity"] !== "info");
  const healthy = serious.length === 0 && status.data.jobs.every((j) => j["status"] === "succeeded" || j["status"] === "running" || j["status"] === "skipped_paused");

  return (
    <div className="overview">
      <SinceLastVisit rows={rows} unread={unread} go={go} />
      <div className="kpis">
        <Card i={0} title="Items tracked" icon="layers">
          <div className="kpi">
            <div className="kpi-value"><CountUp value={tracked} format={(n) => Math.round(n).toLocaleString()} /></div>
            <div className="kpi-foot"><span className="faint small">across {counts.length ? new Set(counts.map((c) => c["platform_id"])).size : 0} platforms</span><Delta value={new24} suffix=" today" /></div>
            <Sparkline values={flowTotal} color="var(--accent)" height={40} />
          </div>
        </Card>
        <Card i={1} title="New in 24 h" icon="clock">
          <div className="kpi">
            <div className="kpi-value"><CountUp value={new24} format={(n) => Math.round(n).toLocaleString()} /></div>
            <div className="kpi-foot"><span className="faint small">first seen in the last day</span></div>
            <Sparkline values={typeCounts.map((x) => x.n)} bars color="var(--accent-2)" height={40} />
          </div>
        </Card>
        <Card i={2} title="Rising now" icon="emerging">
          <div className="kpi">
            <div className="kpi-value"><CountUp value={rising.length} format={(n) => Math.round(n).toLocaleString()} /></div>
            <div className="kpi-foot"><span className="faint small">emerging or early-stage</span><span className="faint small">{rows.length ? `${((100 * rising.length) / rows.length).toFixed(0)}%` : ""}</span></div>
            <Sparkline values={velocities.slice(0, 40).reverse()} color="var(--good)" height={40} />
          </div>
        </Card>
        <Card i={3} title="Fastest growth" icon="bolt">
          <div className="kpi">
            <div className="kpi-value">{topVel === null ? <span className="muted">Not available</span> : <><CountUp value={topVel} format={fmtNum} /><span className="unit">/h</span></>}</div>
            <div className="kpi-foot"><span className="faint small">views or viewers per hour</span></div>
            <Sparkline values={velocities.slice(0, 24)} bars color="var(--warn)" height={40} />
          </div>
        </Card>
        <Card i={4} title="Budget this month" icon="wallet">
          <div className="kpi">
            {hasBudget ? <>
            <div className="kpi-value">$<CountUp value={spent} format={(n) => n.toFixed(2)} /><span className="unit">of ${cap.toFixed(0)}</span></div>
            <div className="kpi-foot"><span className="faint small">{cap > 0 ? `${((100 * spent) / cap).toFixed(1)}% used` : ""}</span><span className="faint small">hard cap</span></div>
            <div className="track" style={{ height: 10, marginTop: 14 }}><span style={{ width: `${Math.max(1.5, Math.min(100, (100 * spent) / Math.max(cap, 1e-9)))}%`, background: "linear-gradient(90deg, var(--good), var(--accent-2))" }} /></div>
            </> : <>
            <div className="kpi-value"><span className="muted">Not available</span></div>
            <div className="kpi-foot"><span className="faint small">Only the owner sees the budget</span></div>
            </>}
          </div>
        </Card>
      </div>

      <div className="bento" style={{ marginTop: 14 }}>
        <Card span={8} i={5} className="hero" title="Content flow" icon="trending-now" sub="New items by publish or go-live time, last 7 days in 6-hour steps"
          right={<Legend items={series.map((s) => ({ label: s.label, color: s.color }))} />}>
          <StreamGraph series={series} ticks={tl.ticks} height={352} />
        </Card>

        <Card span={4} i={6} title="Momentum radar" icon="overview" sub="Average score of the top 25 items per platform and format">
          {groups.length === 0 ? <Empty height={240}>No scored items yet</Empty> : (
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 10 }}>
              <RadialBars size={232} bars={groups.map((x) => ({
                label: `${PLATFORM_LABEL[x.p] ?? x.p} ${TYPE_LABEL[x.t] ?? x.t}`.replace("Live stream", "Live"),
                value: x.value, max: 100, color: ringColor(x.p, x.t),
                detail: <>Avg top score {x.value.toFixed(1)} · {x.n} items · {x.rising} rising</>,
              }))} />
              <div style={{ width: "100%", display: "flex", flexDirection: "column" }}>
                {groups.map((x) => (
                  <div key={x.k} className="stat-row" style={{ padding: "5px 0" }}>
                    <span style={{ display: "flex", alignItems: "center", gap: 8 }}><Dot color={ringColor(x.p, x.t)} />{PLATFORM_LABEL[x.p] ?? x.p} {TYPE_LABEL[x.t] ?? x.t}</span>
                    <span className="tabnum"><b>{x.value.toFixed(1)}</b><span className="faint small"> · {x.rising} rising</span></span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </Card>

        <Card span={5} i={7} title="Breaking out" icon="emerging" sub="Highest-scoring items that are emerging or early-stage"
          right={<button className="btn" style={{ height: 28 }} onClick={() => go("emerging")}>See all</button>}>
          {topRising.length === 0 ? <Empty height={200}>Nothing is breaking out right now. Stages appear once items have a few snapshots.</Empty> : (
            <div className="list" style={{ gap: 6 }}>
              {topRising.map((r, i) => (
                <div key={String(r["item_id"])} className="rise-row" style={{ ["--i" as string]: i }}>
                  <ScoreRing score={num(r["score"])} size={40} color={platformColor(r["platform_id"])} />
                  <div style={{ minWidth: 0 }}>
                    <button className="title link" style={{ fontSize: 12.5 }} onClick={() => open(r["url"])}>{String(r["title"] ?? "(untitled)")}</button>
                    <div className="meta"><PlatformTag id={r["platform_id"]} /><span className="faint">{TYPE_LABEL[String(r["content_type"])] ?? ""}</span></div>
                  </div>
                  <div style={{ width: 110 }}>
                    <div className="track" style={{ height: 6 }}><span style={{ width: `${(100 * (num(r["velocity"]) ?? 0)) / maxVel}%`, background: platformColor(r["platform_id"]), ["--i" as string]: i }} /></div>
                    <div className="faint tiny" style={{ marginTop: 4, textAlign: "right" }}>{fmtNum(r["velocity"])}/h</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card span={4} i={8} title="Genre share" icon="genres" sub="Share of total trend score by genre"
          right={<button className="btn" style={{ height: 28 }} onClick={() => go("genres")}>Explore</button>}>
          {slices.length === 0 ? <Empty height={200}>Genres appear after the next scoring run</Empty> : (
            <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
              <Donut slices={slices} size={170} thickness={16} center={<div><div style={{ fontSize: 22, fontWeight: 700 }}>{g.length}</div><div className="faint tiny">genres</div></div>} />
              <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 7 }}>
                {slices.map((s) => (
                  <div key={s.label} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12 }}>
                    <Dot color={s.color} /><span className="muted" style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{s.label}</span>
                    <span className="tabnum">{gTotal ? `${((100 * s.value) / gTotal).toFixed(0)}%` : ""}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </Card>

        <Card span={3} i={9} title="System" icon="bolt" right={<span className="live-pill" style={{ height: 24 }}><span className={`pulse ${healthy ? "" : "warn"}`} />{healthy ? "All good" : "Check"}</span>}>
          {hasBudget && <Gauge value={spent} max={cap} size={190} label={<>${spent.toFixed(2)}</>} sub={`of $${cap.toFixed(0)} budget`} />}
          <div style={{ marginTop: 6 }}>
            {status.data.jobs.map((j) => (
              <div key={String(j["job"])} className="stat-row">
                <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <span className={`pulse ${j["status"] === "failed" ? "bad" : j["status"] === "partial" ? "warn" : ""}`} />
                  {String(j["job"]).replace("collect-", "").replace(/^./, (c) => c.toUpperCase())}
                </span>
                <span className="faint small">{JOB_LABEL[String(j["status"])] ?? String(j["status"])} · {timeAgo(j["finished_at"] ?? j["started_at"])}</span>
              </div>
            ))}
            {flags.length > 0 && (
              <button className="stat-row link" style={{ width: "100%" }} onClick={() => go("platforms")} title="Open Platform Analytics to see the data-quality flags">
                <span style={{ display: "flex", alignItems: "center", gap: 8 }}><span className={`pulse ${serious.length ? "warn" : ""}`} />Data checks</span>
                <span className="faint small">{flags.length} open flag{flags.length === 1 ? "" : "s"}</span>
              </button>
            )}
          </div>
        </Card>

        <Card span={6} i={10} title="Score distribution" icon="platforms" sub="How the latest trend scores are spread (0 to 100)">
          <Histogram values={scores(rows)} bins={25} max={100} height={130} color="var(--accent)" label={(lo, hi) => `Score ${lo.toFixed(0)}–${hi.toFixed(0)}`} />
        </Card>

        <Card span={6} i={11} title="Top creators right now" icon="creators" sub="By their best item's trend score"
          right={<button className="btn" style={{ height: 28 }} onClick={() => go("creators")}>Leaderboard</button>}>
          {creators.length === 0 ? <Empty>No creators yet</Empty> : (
            <BarList format={(v) => v.toFixed(0)} rows={creators.map((c) => ({ key: c.k, value: c.score, color: platformColor(c.p), onClick: () => open(c.url),
              label: <span style={{ display: "inline-flex", alignItems: "center", gap: 7 }}><Dot color={platformColor(c.p)} />{c.name}</span> }))} />
          )}
        </Card>
      </div>
      <Paused feature="overview.discord" compact><DiscordStrip /></Paused>
      <p className="faint tiny" style={{ marginTop: 14 }}>Scores last computed {timeAgo(rows[0]?.["computed_at"])}. All figures come from your own collected data; nothing is estimated or filled in.</p>
    </div>
  );
}
