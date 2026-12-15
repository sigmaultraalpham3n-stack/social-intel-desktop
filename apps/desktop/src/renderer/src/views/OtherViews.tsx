import { ExportButton, TOPIC_COLUMNS, rowColumns } from "../components/Export";
import { Fragment, useState } from "react";
import type { Row } from "@sid/validation";
import { useData } from "../lib/useData";
import { fmtNum, num, PLATFORM_LABEL, TYPE_LABEL, timeAgo } from "../lib/format";
import { platformColor, seriesColor, typeColor } from "../lib/colors";
import { avg, groupBy, isRising, scores } from "../lib/derive";
import { Card, Dot, Empty, Legend, PlatformTag } from "../components/ui";
import { BarList, BubblePack, Donut, Histogram, Radar, ScoreRing } from "../components/charts/Charts";
import { Chips, Confidence, StageBadge, Status, open } from "./common";
import { Star } from "../lib/saved";
import { TopicHistory } from "../components/History";
import { HideButton, LanguageFilter } from "../components/LanguageFilter";
import { applyLanguageFilter, topicIsEnglish, topicKey, useLanguageFilter } from "../lib/english";

type Platform = "youtube" | "twitch";
type Items = { view: "items"; rows: Row[] };

/* ------------------------------------------------------------------ Topics */
export function TopicsView() {
  const [platform, setPlatform] = useState<Platform | "">("");
  const q = useData<{ view: "topics"; rows: Row[] }>({ view: "topics", limit: 200, ...(platform ? { platform } : {}) });
  const lf = useLanguageFilter();
  const raw = q.data?.rows ?? [];
  const { shown: rows, foreign, manual } = applyLanguageFilter(raw, lf, topicIsEnglish, topicKey);
  const [expanded, setExpanded] = useState<string | null>(null);
  const pack = rows.slice(0, 60).map((r) => {
    const c = (r["components"] ?? {}) as Record<string, unknown>;
    return {
      id: String(r["topic_id"]), value: Math.max(1, (num(r["source_count"]) ?? 1) * Math.pow((num(r["score"]) ?? 0) / 100, 2)), color: platformColor(r["platform_id"]), label: String(r["label"]),
      detail: <>{PLATFORM_LABEL[String(r["platform_id"])] ?? ""} · score {fmtNum(r["score"])} · {fmtNum(r["source_count"])} creators · {fmtNum(c["items"])} items</>,
    };
  });
  return (
    <div>
      <div className="filters">
        <Chips<Platform> value={platform} onChange={setPlatform} options={[["", "All platforms"], ["youtube", "YouTube"], ["twitch", "Twitch"]]} />
        <LanguageFilter foreign={foreign} manual={manual} />
        <ExportButton name="trending-topics" rows={rows} columns={TOPIC_COLUMNS} />
      </div>
      <Status loading={q.loading} error={q.error} empty={!q.loading && raw.length === 0} onRetry={q.reload} />
      {raw.length > 0 && rows.length === 0 && <Empty>Every hashtag here is hidden by the English only filter or by you. Untick English only, or press Show again, to see them.</Empty>}
      {rows.length > 0 && (
        <Card i={0} title="Topic universe" icon="topics" sub="Each bubble is a hashtag; bigger means more creators using it and a higher trend score. Hover for details."
          right={<Legend items={[...new Set(rows.map((r) => String(r["platform_id"])))].map((p) => ({ label: PLATFORM_LABEL[p] ?? p, color: platformColor(p) }))} />} style={{ marginBottom: 14 }}>
          <BubblePack items={pack} height={400} />
        </Card>
      )}
      {rows.length > 0 && (
        <Card i={1} className="flush">
          <table className="table">
            <thead><tr><th>#</th><th aria-label="Saved" /><th>Topic</th><th>Platform</th><th className="num">Score</th><th>Stage</th><th className="num">Creators</th><th className="num">Items</th><th>Confidence</th><th aria-label="Hide" /></tr></thead>
            <tbody>
              {rows.map((r, i) => {
                const c = (r["components"] ?? {}) as Record<string, unknown>;
                const id = String(r["topic_id"]);
                return (
                  <Fragment key={id}>
                  <tr className="clickable" onClick={() => setExpanded((e) => (e === id ? null : id))} title="Click to see how this topic has trended">
                    <td className="faint tabnum">{i + 1}</td>
                    <td style={{ width: 30 }}><Star type="topic" id={r["topic_id"]} size={16} /></td>
                    <td><b>{String(r["label"])}</b> <span className="faint tiny">{expanded === id ? "▾" : "▸"}</span></td>
                    <td><PlatformTag id={r["platform_id"]} /></td>
                    <td className="num"><b>{fmtNum(r["score"])}</b></td>
                    <td><StageBadge stage={r["stage"]} /></td>
                    <td className="num">{fmtNum(r["source_count"])}</td>
                    <td className="num">{fmtNum(c["items"])}</td>
                    <td><Confidence value={r["confidence"]} /></td>
                    <td style={{ width: 30 }}><HideButton k={topicKey(r)} what="this hashtag" /></td>
                  </tr>
                  {expanded === id && <tr className="expand"><td colSpan={10}><TopicHistory topicId={id} color={platformColor(r["platform_id"])} /></td></tr>}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </Card>
      )}
      <p className="faint tiny">Matching the same topic across platforms arrives with AI insights.</p>
    </div>
  );
}

/* ------------------------------------------------------------------ Creators */
export function CreatorsView() {
  const [platform, setPlatform] = useState<Platform | "">("");
  const q = useData<{ view: "creators"; rows: Row[] }>({ view: "creators", limit: 200, ...(platform ? { platform } : {}) });
  // Once creator scores exist (migration 000015) rank by them; otherwise by average item score.
  const raw = q.data?.rows ?? [];
  const hasCreatorScore = raw.some((r) => num(r["creator_score"]) !== null);
  const rankScore = (r: Row) => (hasCreatorScore ? num(r["creator_score"]) : null) ?? num(r["avg_score"]);
  const rows = hasCreatorScore ? [...raw].sort((a, b) => (rankScore(b) ?? -1) - (rankScore(a) ?? -1)) : raw;
  const podium = rows.slice(0, 3);
  const order = [1, 0, 2].filter((i) => podium[i]);
  return (
    <div>
      <div className="filters">
        <Chips<Platform> value={platform} onChange={setPlatform} options={[["", "All platforms"], ["youtube", "YouTube"], ["twitch", "Twitch"]]} />
        <ExportButton name="rising-creators" rows={rows} columns={rowColumns(rows)} />
      </div>
      <Status loading={q.loading} error={q.error} empty={!q.loading && rows.length === 0} onRetry={q.reload} />
      {podium.length > 0 && (
        <div className="podium">
          {order.map((idx, k) => {
            const r = podium[idx]!;
            const color = platformColor(r["platform_id"]);
            return (
              <div key={String(r["creator_id"])} className={`card podium-${idx + 1}`} style={{ ["--i" as string]: k }}>
                <div className="podium-medal" style={{ background: idx === 0 ? "linear-gradient(135deg,#fde68a,#f59e0b)" : idx === 1 ? "linear-gradient(135deg,#e5e7eb,#9ca3af)" : "linear-gradient(135deg,#fdba74,#c2410c)" }}>{idx + 1}</div>
                <ScoreRing score={rankScore(r)} size={idx === 0 ? 86 : 70} color={color} />
                <button className="link" style={{ fontWeight: 700, fontSize: 15, textAlign: "center" }} onClick={() => open(r["creator_url"])}>{String(r["creator_name"] ?? "Not available")}</button>
                <PlatformTag id={r["platform_id"]} />
                <div className="faint small">{fmtNum(r["items"])} trending items · best {fmtNum(r["best_score"])}</div>
                {num(r["followers"]) !== null && <div className="faint small">{fmtNum(r["followers"])} subscribers{growthText(r)}</div>}
              </div>
            );
          })}
        </div>
      )}
      {rows.length > 0 && (
        <Card i={3} title="Leaderboard" icon="creators" sub={hasCreatorScore
            ? "Ranked by creator score: subscriber growth over the last day (45%), how well their trending items score (40%) and channel size (15%). Twitch creators (no follower counts available) are ranked by their item scores."
            : "Ranked by the average trend score of each creator's items in the latest run. Creator scores with subscriber growth appear after the next backend update."}>
          <div className="leader">
            {rows.map((r, i) => (
              <div key={String(r["creator_id"])} className="leader-row" style={{ ["--i" as string]: Math.min(i, 30) }}>
                <span className="rank">{i + 1}</span>
                <span style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
                  <Dot color={platformColor(r["platform_id"])} />
                  <button className="link" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} onClick={() => open(r["creator_url"])}>{String(r["creator_name"] ?? "Not available")}</button>
                  <Star type="creator" id={r["creator_id"]} size={15} />
                </span>
                <span className="track" style={{ height: 7 }}><span style={{ width: `${Math.max(0, Math.min(100, num(r["avg_score"]) ?? 0))}%`, background: `linear-gradient(90deg, color-mix(in srgb, ${platformColor(r["platform_id"])} 40%, transparent), ${platformColor(r["platform_id"])})`, ["--i" as string]: Math.min(i, 30) }} /></span>
                <span className="tabnum"><b>{fmtNum(rankScore(r))}</b></span>
                <span className="faint small tabnum" title={num(r["followers"]) !== null ? `${fmtNum(r["followers"])} subscribers${growthText(r)}` : "Subscriber count not available"}>
                  {num(r["followers"]) !== null ? `${fmtNum(r["followers"])} subs` : `${fmtNum(r["items"])} items`}
                </span>
                <span className="small tabnum" style={{ color: (num(r["emerging_items"]) ?? 0) + (num(r["early_items"]) ?? 0) > 0 ? "var(--good)" : "var(--text-3)" }}>{fmtNum((num(r["emerging_items"]) ?? 0) + (num(r["early_items"]) ?? 0))} rising</span>
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}

/** " · +1.2K/day (+3.4%)" from real snapshots, or "" when there is no earlier snapshot yet. */
function growthText(r: Row): string {
  const perDay = num(r["followers_per_day"]);
  const rate = num(r["follower_growth_rate"]);
  if (perDay === null) return "";
  const sign = perDay >= 0 ? "+" : "−";
  return ` · ${sign}${fmtNum(Math.abs(perDay))}/day${rate !== null ? ` (${sign}${Math.abs(100 * rate).toFixed(1)}%)` : ""}`;
}

/* ------------------------------------------------------------------ Genres */
export function GenresView() {
  const q = useData<{ view: "genres"; rows: Row[] }>({ view: "genres" });
  const items = useData<Items>({ view: "items", limit: 500 });
  const rows = q.data?.rows ?? [];
  const its = items.data?.rows ?? [];
  const platforms = [...new Set(its.map((r) => String(r["platform_id"])))].sort();
  const genreNames = new Map(rows.map((r) => [String(r["slug"]), String(r["name"])]));
  const cells = groupBy(its.filter((r) => r["genre_slug"]), (r) => `${String(r["genre_slug"])}|${String(r["platform_id"])}`);
  const genreOrder = [...new Set([...rows.map((r) => String(r["slug"])), ...its.map((r) => String(r["genre_slug"] ?? "")).filter(Boolean)])];
  const heatVal = (g: string, p: string) => scores(cells.get(`${g}|${p}`) ?? []).reduce((a, b) => a + b, 0);
  const heatMax = Math.max(1, ...genreOrder.flatMap((g) => platforms.map((p) => heatVal(g, p))));
  return (
    <div>
      <Status loading={q.loading} error={q.error} empty={!q.loading && rows.length === 0} onRetry={q.reload} />
      {rows.length > 0 && (
        <div className="bento">
          <Card span={7} i={0} title="Genre × platform heatmap" icon="genres" sub="Total trend score per genre on each platform. Brighter means hotter; hover a cell for the numbers.">
            {platforms.length === 0 ? <Empty>Loading items…</Empty> : (
              <div className="heat" style={{ gridTemplateColumns: `minmax(120px, 180px) repeat(${platforms.length}, minmax(0, 1fr))` }}>
                <span />
                {platforms.map((p) => <span key={p} className="heat-label" style={{ justifyContent: "center", fontWeight: 600, color: platformColor(p) }}>{PLATFORM_LABEL[p] ?? p}</span>)}
                {genreOrder.map((g, gi) => (
                  <HeatRow key={g} name={genreNames.get(g) ?? g} cells={platforms.map((p) => ({ p, v: heatVal(g, p), n: (cells.get(`${g}|${p}`) ?? []).length }))} max={heatMax} gi={gi} cols={platforms.length} />
                ))}
              </div>
            )}
          </Card>
          <Card span={5} i={1} title="Popularity ranking" icon="trending-now" sub="Sum of trend scores across all platforms">
            <BarList format={(v) => fmtNum(v)} rows={rows.map((r, i) => ({ key: String(r["slug"]), value: num(r["popularity_score"]) ?? 0, color: seriesColor(i), label: String(r["name"]) }))} />
            <div style={{ marginTop: 16 }}>
              {rows.map((r) => {
                const mix = (r["stage_mix"] ?? {}) as Record<string, number>;
                return (
                  <div key={String(r["slug"])} className="stat-row">
                    <span className="muted">{String(r["name"])}</span>
                    <span className="small"><b className="tabnum">{fmtNum(mix["items"])}</b> items · <span style={{ color: "var(--good)" }}>{fmtNum(mix["emerging"])} emerging</span> · <span style={{ color: "var(--warn)" }}>{fmtNum(mix["early"])} early</span></span>
                  </div>
                );
              })}
            </div>
          </Card>
        </div>
      )}
      <p className="faint tiny">Genres come from platform categories until AI classification is added.</p>
    </div>
  );
}

function HeatRow({ name, cells, max, gi, cols }: { name: string; cells: { p: string; v: number; n: number }[]; max: number; gi: number; cols: number }) {
  return (
    <>
      <span className="heat-label">{name}</span>
      {cells.map(({ p, v, n }, ci) => {
        const f = v / max;
        return (
          <span key={p} className="heat-cell" title={`${name} on ${PLATFORM_LABEL[p] ?? p}: total score ${Math.round(v)} from ${n} items`}
            style={{ ["--i" as string]: gi * cols + ci, background: v > 0 ? `color-mix(in srgb, ${platformColor(p)} ${Math.round(12 + 78 * Math.sqrt(f))}%, var(--surface-2))` : "var(--surface-2)", color: f > 0.35 ? "#fff" : "var(--text-2)", boxShadow: f > 0.5 ? `0 0 16px -4px ${platformColor(p)}` : "none" }}>
            {v > 0 ? n : "–"}
          </span>
        );
      })}
    </>
  );
}

/* ------------------------------------------------------------------ Platforms */
const JOB_LABEL: Record<string, string> = { succeeded: "Healthy", partial: "Partly OK", failed: "Failed", running: "Running", skipped_paused: "Paused", skipped_budget: "Budget limit" };

export function PlatformsView() {
  const status = useData<{ view: "status"; jobs: Row[]; counts: Row[]; budget: Row[]; flags: Row[] }>({ view: "status" });
  const items = useData<Items>({ view: "items", limit: 500 });
  if (!status.data) return <Status loading={status.loading} error={status.error} empty={false} onRetry={status.reload} />;
  const its = items.data?.rows ?? [];
  const byP = groupBy(its, (r) => String(r["platform_id"]));
  const counts = groupBy(status.data.counts, (c) => String(c["platform_id"]));
  const platforms = [...new Set([...counts.keys(), ...byP.keys()])];
  const metrics = platforms.map((p) => {
    const rs = byP.get(p) ?? [];
    const sc = scores(rs);
    const eng = rs.map((r) => num(r["engagement_rate"])).filter((v): v is number => v !== null);
    const vel = rs.map((r) => num(r["velocity"])).filter((v): v is number => v !== null && v > 0).sort((a, b) => a - b);
    return {
      p, rs,
      items: (counts.get(p) ?? []).reduce((s, c) => s + (num(c["items"]) ?? 0), 0),
      new24: (counts.get(p) ?? []).reduce((s, c) => s + (num(c["new_24h"]) ?? 0), 0),
      avgScore: avg(sc), topScore: avg([...sc].sort((a, b) => b - a).slice(0, 20)),
      rising: rs.length ? rs.filter(isRising).length / rs.length : 0,
      eng: eng.length ? avg(eng) : null,
      medVel: vel.length ? vel[Math.floor(vel.length / 2)]! : 0,
    };
  });
  const maxOf = (f: (m: (typeof metrics)[number]) => number) => Math.max(1e-9, ...metrics.map(f));
  const axes = ["Items", "New 24 h", "Avg score", "Top-20 score", "Rising share", "Median growth"];
  const radar = metrics.map((m) => ({
    key: m.p, label: PLATFORM_LABEL[m.p] ?? m.p, color: platformColor(m.p),
    values: [m.items / maxOf((x) => x.items), m.new24 / maxOf((x) => x.new24), m.avgScore / 100, m.topScore / 100, m.rising / maxOf((x) => x.rising), Math.log10(1 + m.medVel) / Math.log10(1 + maxOf((x) => x.medVel))],
  }));
  return (
    <div className="bento">
      <Card span={5} i={0} title="Platform fingerprint" icon="platforms" sub="Each platform's shape across six measures, scaled to the strongest platform"
        right={<Legend items={radar.map((r) => ({ label: r.label, color: r.color }))} />}>
        <div style={{ display: "grid", placeItems: "center" }}>{items.data ? <Radar axes={axes} series={radar} size={320} /> : <Empty height={300}>Loading…</Empty>}</div>
      </Card>
      <div className="span-7" style={{ display: "grid", gap: 14, gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", alignContent: "start" }}>
        {metrics.map((m, i) => {
          const types = (counts.get(m.p) ?? []).map((c) => ({ label: TYPE_LABEL[String(c["content_type"])] ?? String(c["content_type"]), value: num(c["items"]) ?? 0, color: typeColor(c["content_type"]) }));
          const job = status.data!.jobs.find((j) => j["platform_id"] === m.p || String(j["job"]).endsWith(m.p));
          return (
            <Card key={m.p} i={i + 1} title={<span style={{ display: "flex", alignItems: "center", gap: 8 }}><Dot color={platformColor(m.p)} />{PLATFORM_LABEL[m.p] ?? m.p}</span>}
              right={job ? <span className="live-pill" style={{ height: 24 }}><span className={`pulse ${job["status"] === "failed" ? "bad" : job["status"] === "partial" ? "warn" : ""}`} />{JOB_LABEL[String(job["status"])] ?? String(job["status"])}</span> : null}>
              <div style={{ display: "flex", gap: 14, alignItems: "center" }}>
                <Donut slices={types} size={110} thickness={12} center={<div><div style={{ fontWeight: 700, fontSize: 16 }}>{fmtNum(m.items)}</div><div className="faint tiny">items</div></div>} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div className="stat-row"><span className="muted">New in 24 h</span><b className="tabnum">{fmtNum(m.new24)}</b></div>
                  <div className="stat-row"><span className="muted">Avg score</span><b className="tabnum">{m.avgScore.toFixed(1)}</b></div>
                  <div className="stat-row"><span className="muted">Rising</span><b className="tabnum">{(100 * m.rising).toFixed(0)}%</b></div>
                  <div className="stat-row"><span className="muted">Engagement</span><b className="tabnum">{m.eng === null ? "Not available" : `${(100 * m.eng).toFixed(1)}%`}</b></div>
                </div>
              </div>
              <div className="faint tiny" style={{ margin: "10px 0 4px" }}>Score spread (0 to 100)</div>
              <Histogram values={scores(m.rs)} bins={20} max={100} height={46} color={platformColor(m.p)} label={(lo, hi) => `Score ${lo.toFixed(0)}–${hi.toFixed(0)}`} />
              {job && <div className="faint tiny" style={{ marginTop: 8 }}>Last collection {timeAgo(job["finished_at"] ?? job["started_at"])}{job["error"] ? ` · ${String(job["error"])}` : ""}</div>}
            </Card>
          );
        })}
      </div>
      <DataQualityCard flags={status.data.flags ?? []} i={metrics.length + 1} />
    </div>
  );
}

const SEVERITY_CLASS: Record<string, string> = { critical: "bad", warning: "warn", info: "" };

/** Human wording for one data-quality flag. Only uses values the check recorded; nothing is estimated. */
export function describeFlag(f: Row): { title: string; detail: string } {
  const d = (f["detail"] ?? {}) as Record<string, unknown>;
  const entity = String(f["entity_id"] ?? "");
  const name = f["item_title"] ? String(f["item_title"]) : entity;
  switch (f["flag"]) {
    case "stale": {
      const job = entity.replace(/^cron:/, "").replace(/^collect-/, "").replace(/-/g, " ");
      return { title: `${job.replace(/^./, (c) => c.toUpperCase())} needs attention`, detail: `${String(d["reason"] ?? "not running")}${d["last_success"] ? ` · last success ${timeAgo(d["last_success"])}` : ""}` };
    }
    case "implausible_jump":
      return { title: `Views jumped suddenly: ${name}`, detail: `${fmtNum(d["previous"])} → ${fmtNum(d["latest"])} views within a few hours. It may be real, or a platform counting glitch.` };
    case "suspicious_engagement":
      return { title: `More likes than views: ${name}`, detail: `${fmtNum(d["likes"])} likes vs ${fmtNum(d["views"])} views reported by the platform.` };
    case "metric_regression":
      return { title: `Views went down: ${name}`, detail: `${fmtNum(d["previous"])} → ${fmtNum(d["latest"])}. Usually the platform removing invalid views. Growth for that update is not scored.` };
    default:
      return { title: `${String(f["flag"])}: ${name}`, detail: "" };
  }
}

function DataQualityCard({ flags, i }: { flags: Row[]; i: number }) {
  return (
    <Card span={12} i={i} title="Data quality" icon="bolt" sub="Automatic hourly checks. Flags never change or delete data; they tell you when a number deserves a second look.">
      {flags.length === 0 ? (
        <div className="muted small">No open flags. Collectors are running on schedule and no suspicious numbers were found in the last 7 days.</div>
      ) : (
        <div>
          {flags.slice(0, 30).map((f) => {
            const { title, detail } = describeFlag(f);
            return (
              <div key={String(f["id"])} className="stat-row" style={{ alignItems: "flex-start", gap: 12 }}>
                <span style={{ display: "flex", gap: 8, minWidth: 0 }}>
                  <span className={`pulse ${SEVERITY_CLASS[String(f["severity"])] ?? ""}`} style={{ marginTop: 6 }} />
                  <span style={{ minWidth: 0 }}>
                    {f["item_url"] ? <button className="link" onClick={() => open(f["item_url"])}>{title}</button> : <b>{title}</b>}
                    {detail && <div className="faint small">{detail}</div>}
                  </span>
                </span>
                <span className="faint small" style={{ whiteSpace: "nowrap" }}>{timeAgo(f["created_at"])}</span>
              </div>
            );
          })}
          {flags.length > 30 && <div className="faint small">and {flags.length - 30} more</div>}
        </div>
      )}
    </Card>
  );
}

/* ------------------------------------------------------------------ Coming soon */
export function ComingSoon({ title, icon, lines }: { title: string; icon: string; lines: string[] }) {
  return (
    <div className="bento">
      <Card span={7} i={0} title={title} icon={icon}>
        <div className="soon">
          <div className="soon-orb" />
          <div>
            {lines.map((l) => <p key={l} className="muted small" style={{ margin: "0 0 8px" }}>{l}</p>)}
            <p className="faint tiny" style={{ margin: 0 }}>No sample or placeholder numbers are ever shown.</p>
          </div>
        </div>
      </Card>
    </div>
  );
}
